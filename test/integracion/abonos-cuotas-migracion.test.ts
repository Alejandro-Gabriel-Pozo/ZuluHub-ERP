import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { productoDeBase } from "./catalogo-apoyo";
import { crearBaseAparte } from "./entorno";
import { acepta, conAppDe, crearMundo, type Mundo } from "./fiscal-apoyo";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";
import { crearParte } from "./reservas-estadia-cliente-apoyo";
import { esperarBloqueo, type Intento, type SesionDePrueba } from "./sesiones";
import { nombreUnico } from "./unicos";

/**
 * Migración 0441 (cuotas de un abono; DEC-RES-193): SQL directo con el rol de la aplicación. Previene: cobrar dos veces una cuota, dar de baja un mes ya cobrado (también con los dos pedidos a la
 * vez, en cualquier orden y sin abrazo mortal), un ticket anulado con la cuota todavía cobrada, un cobro liberado sin anular el ticket y una reversión que descarta datos.
 * El ticket se carga salteando las reglas de ventas: acá interesan las de las cuotas.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });
const AHORA = "2027-01-01T12:00:00Z";

describe.skipIf(base === null)("migración 0441: cuotas de un abono (SQL directo)", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let dueno: pg.Client;
  let m: Mundo;
  let numero = 0;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    m = await crearMundo(dueno);
  });
  afterAll(async () => {
    await dueno.end();
    await propia.destruir();
  });

  const motivo = (r: Intento) => (r.ok ? null : (r.restriccion ?? r.codigo));

  /** Un abono desde enero, ya confirmado. */
  const abono = async (): Promise<string> => {
    const id = randomUUID();
    const parte = await crearParte(dueno, m);
    const producto = await productoDeBase(dueno, m.empresa, { nombre: nombreUnico("Cuota") });
    await conAppDe(propia.base, m, async (s) => {
      acepta(
        await s.intentar(
          `insert into abono (id, empresa_id, sucursal_id, parte_id, producto_id, desde_mes, creado_por, dado_de_alta_en)
           values ($1, $2, $3, $4, $5, '2027-01-01', $6, $7)`,
          [id, m.empresa, m.sucursal, parte, producto, m.persona, AHORA],
        ),
      );
      expect((await s.confirmar()).ok).toBe(true);
    });
    return id;
  };

  const generar = (s: SesionDePrueba, id: string, de: string, mes: string): Promise<Intento> =>
    s.intentar(
      `insert into cuota_de_abono (id, empresa_id, sucursal_id, abono_id, mes, importe, generada_por, generada_en)
       values ($1, $2, $3, $4, $5, '100.00', $6, $7)`,
      [id, m.empresa, m.sucursal, de, mes, m.persona, AHORA],
    );
  const cuota = async (de: string, mes: string): Promise<string> => {
    const id = randomUUID();
    await conAppDe(propia.base, m, async (s) => {
      acepta(await generar(s, id, de, mes));
      expect((await s.confirmar()).ok).toBe(true);
    });
    return id;
  };
  const ticket = async (total = "100.00"): Promise<string> => {
    const id = randomUUID();
    numero += 1;
    await dueno.query("set session_replication_role = replica");
    await dueno.query(
      `insert into ticket (id, empresa_id, sucursal_id, cuenta_id, numero, fecha_negocio, estado, total, emitido_por, emitido_en)
       values ($1, $2, $3, $4, $5, '2027-01-01', 'COBRADO', $6, $7, $8)`,
      [id, m.empresa, m.sucursal, randomUUID(), numero, total, m.persona, AHORA],
    );
    await dueno.query("reset session_replication_role");
    return id;
  };
  const cobrar = (s: SesionDePrueba, deCuota: string, conTicket: string): Promise<Intento> =>
    s.intentar(
      `insert into cobro_de_cuota (id, empresa_id, cuota_id, ticket_id, cobrado_por, cobrado_en)
       values ($1, $2, $3, $4, $5, $6)`,
      [randomUUID(), m.empresa, deCuota, conTicket, m.persona, AHORA],
    );
  const baja = (s: SesionDePrueba, id: string, hasta: string): Promise<Intento> =>
    s.intentar(
      "update abono set hasta_mes = $2, baja_por = $3, baja_en = $4, version = 2 where id = $1",
      [id, hasta, m.persona, AHORA],
    );

  it("una cuota por abono y mes, solo de un mes que el abono cobra", async () => {
    const a = await abono();
    await cuota(a, "2027-01-01");
    await conAppDe(propia.base, m, async (s) => {
      expect(motivo(await generar(s, randomUUID(), a, "2027-01-01"))).toBe("cuota_de_abono_mes_uk");
      expect(motivo(await generar(s, randomUUID(), a, "2026-12-01"))).toBe("cuota_fuera_del_abono");
      acepta(await baja(s, a, "2027-02-01"));
      expect(motivo(await generar(s, randomUUID(), a, "2027-03-01"))).toBe("cuota_fuera_del_abono");
    });
  });

  it("se cobra con un ticket por el mismo importe y una sola vez; cobrada no se ajusta", async () => {
    const q = await cuota(await abono(), "2027-01-01");
    const [uno, otro, distinto] = [await ticket(), await ticket(), await ticket("99.99")];
    const ajustar = (s: SesionDePrueba, version: number) =>
      s.intentar(
        "update cuota_de_abono set importe = '100.00', motivo_de_ajuste = 'Descuento', version = $2 where id = $1",
        [q, version],
      );
    await conAppDe(propia.base, m, async (s) => {
      expect(motivo(await cobrar(s, q, distinto))).toBe("cobro_de_cuota_ticket");
      acepta(await ajustar(s, 2));
      acepta(await cobrar(s, q, uno));
      expect(motivo(await cobrar(s, q, otro))).toBe("cobro_de_cuota_vigente_uk");
      expect(motivo(await ajustar(s, 3))).toBe("cuota_ya_cobrada");
    });
  });

  it("dos cobros a la vez de la misma cuota: entra uno solo", async () => {
    const q = await cuota(await abono(), "2027-01-01");
    const [uno, otro] = [await ticket(), await ticket()];
    await conAppDe(propia.base, m, async (s1) => {
      await conAppDe(propia.base, m, async (s2) => {
        acepta(await cobrar(s1, q, uno));
        const segundo = cobrar(s2, q, otro);
        expect(await esperarBloqueo(dueno, s2.pid)).toBe(true);
        expect((await s1.confirmar()).ok).toBe(true);
        expect(motivo(await segundo)).toBe("cobro_de_cuota_vigente_uk");
      });
    });
  });

  it("primero el cobro y después la baja, a la vez: la baja espera y se rechaza", async () => {
    const a = await abono();
    const q = await cuota(a, "2027-03-01");
    const t = await ticket();
    await conAppDe(propia.base, m, async (cobro) => {
      await conAppDe(propia.base, m, async (otro) => {
        acepta(await cobrar(cobro, q, t));
        const pedida = baja(otro, a, "2027-01-01");
        expect(await esperarBloqueo(dueno, otro.pid)).toBe(true);
        expect((await cobro.confirmar()).ok).toBe(true);
        expect(motivo(await pedida)).toBe("abono_mes_ya_cobrado");
      });
    });
  });

  it("primero la baja y después el cobro, a la vez: el cobro espera y se rechaza", async () => {
    const a = await abono();
    const q = await cuota(a, "2027-03-01");
    const t = await ticket();
    await conAppDe(propia.base, m, async (otro) => {
      await conAppDe(propia.base, m, async (cobro) => {
        acepta(await baja(otro, a, "2027-01-01"));
        const pedido = cobrar(cobro, q, t);
        expect(await esperarBloqueo(dueno, cobro.pid)).toBe(true);
        expect((await otro.confirmar()).ok).toBe(true);
        expect(motivo(await pedido)).toBe("cuota_fuera_del_abono");
      });
    });
  });

  const ajustarA = (s: SesionDePrueba, deCuota: string, importe: string) =>
    s.intentar(
      "update cuota_de_abono set importe = $2, motivo_de_ajuste = 'Descuento', version = 2 where id = $1",
      [deCuota, importe],
    );
  /** Dos pedidos a la vez: el segundo tiene que esperar al primero; devuelve lo que le pasa después. */
  const enOrden = async (
    primero: (s: SesionDePrueba) => Promise<Intento>,
    segundo: (s: SesionDePrueba) => Promise<Intento>,
  ): Promise<string | null> => {
    let fin: string | null = null;
    await conAppDe(propia.base, m, async (s1) => {
      await conAppDe(propia.base, m, async (s2) => {
        acepta(await primero(s1));
        const pedido = segundo(s2);
        expect(await esperarBloqueo(dueno, s2.pid)).toBe(true);
        expect((await s1.confirmar()).ok).toBe(true);
        fin = motivo(await pedido);
        if (fin === null) expect((await s2.confirmar()).ok).toBe(true);
      });
    });
    return fin;
  };

  it("ajuste y cobro a la vez, en los dos órdenes: el que llega segundo ve al primero", async () => {
    const q = await cuota(await abono(), "2027-01-01");
    const t = await ticket();
    expect(
      await enOrden(
        (s) => ajustarA(s, q, "90.00"),
        (s) => cobrar(s, q, t),
      ),
    ).toBe("cobro_de_cuota_ticket");
    const otra = await cuota(await abono(), "2027-01-01");
    const suTicket = await ticket();
    expect(
      await enOrden(
        (s) => cobrar(s, otra, suTicket),
        (s) => ajustarA(s, otra, "90.00"),
      ),
    ).toBe("cuota_ya_cobrada");
  });

  it("generar y dar de baja a la vez, en los dos órdenes, sin abrazo mortal", async () => {
    const a = await abono();
    const q = randomUUID();
    // Primero generar: la baja espera y entra; la cuota queda generada pero ya no se puede cobrar.
    expect(
      await enOrden(
        (s) => generar(s, q, a, "2027-03-01"),
        (s) => baja(s, a, "2027-01-01"),
      ),
    ).toBeNull();
    const t = await ticket();
    await conAppDe(propia.base, m, async (s) => {
      expect(motivo(await cobrar(s, q, t))).toBe("cuota_fuera_del_abono");
    });
    const b = await abono();
    expect(
      await enOrden(
        (s) => baja(s, b, "2027-01-01"),
        (s) => generar(s, randomUUID(), b, "2027-03-01"),
      ),
    ).toBe("cuota_fuera_del_abono");
  });

  it("anular el ticket y volver a cobrar a la vez: el cobro nuevo espera a la anulación y entra; queda uno vigente", async () => {
    const q = await cuota(await abono(), "2027-01-01");
    const [viejo, nuevo] = [await ticket(), await ticket()];
    await conAppDe(propia.base, m, async (s) => {
      acepta(await cobrar(s, q, viejo));
      expect((await s.confirmar()).ok).toBe(true);
    });
    await dueno.query("alter table ticket disable trigger user");
    await dueno.query("alter table ticket enable trigger ticket_cuota_al_anular");
    try {
      await conAppDe(propia.base, m, async (anula) => {
        await conAppDe(propia.base, m, async (cobra) => {
          acepta(
            await anula.intentar("update ticket set estado = 'ANULADO' where id = $1", [viejo]),
          );
          acepta(
            await anula.intentar(
              "update cobro_de_cuota set anulado_por = $2, anulado_en = now() where ticket_id = $1",
              [viejo, m.persona],
            ),
          );
          const pedido = cobrar(cobra, q, nuevo);
          expect(await esperarBloqueo(dueno, cobra.pid)).toBe(true);
          expect((await anula.confirmar()).ok).toBe(true);
          expect(motivo(await pedido)).toBeNull();
          expect((await cobra.confirmar()).ok).toBe(true);
        });
      });
    } finally {
      await dueno.query("alter table ticket enable trigger user");
    }
    const vigentes = await dueno.query<{ ticket_id: string }>(
      "select ticket_id from cobro_de_cuota where cuota_id = $1 and anulado_en is null",
      [q],
    );
    expect(vigentes.rows).toEqual([{ ticket_id: nuevo }]);
  });

  it("solo la aplicación puede cambiar el estado de un ticket, y ella lee los cobros", async () => {
    // El control al anular corre con los permisos de quien anula: un rol nuevo con UPDATE y sin lectura de cobros fallaría al confirmar (o, con RLS, no vería nada).
    const { rows } = await dueno.query<{ rol: string; lee: boolean }>(
      `select r.rolname as rol, has_table_privilege(r.oid, 'public.cobro_de_cuota', 'SELECT') as lee
         from pg_roles r
        where not r.rolsuper and r.rolname !~ '^pg_'
          and r.oid <> (select relowner from pg_class where oid = 'public.ticket'::regclass)
          and has_column_privilege(r.oid, 'public.ticket', 'estado', 'UPDATE')
          and (r.rolname like 'pedernal%' or r.rolcanlogin = false)
        order by 1`,
    );
    expect(rows).toEqual([{ rol: "pedernal_app", lee: true }]);
    const funciones = await dueno.query(
      "select proname from pg_proc where prosecdef and prosrc ~* 'update\\s+(public\\.)?ticket\\y'",
    );
    expect(funciones.rows).toEqual([]);
  });

  it("el cobro y el ticket se anulan juntos o ninguno; anulado, la cuota se vuelve a cobrar", async () => {
    const q = await cuota(await abono(), "2027-01-01");
    const t = await ticket();
    await conAppDe(propia.base, m, async (s) => {
      acepta(await cobrar(s, q, t));
      expect((await s.confirmar()).ok).toBe(true);
    });
    const anularTicket = (s: SesionDePrueba) =>
      s.intentar("update ticket set estado = 'ANULADO' where id = $1", [t]);
    const anularCobro = (s: SesionDePrueba) =>
      s.intentar(
        "update cobro_de_cuota set anulado_por = $2, anulado_en = now() where ticket_id = $1",
        [t, m.persona],
      );
    // Fuera las reglas de ventas sobre el ticket (piden el ejemplar de anulación): queda solo la de 0441.
    await dueno.query("alter table ticket disable trigger user");
    await dueno.query("alter table ticket enable trigger ticket_cuota_al_anular");
    const alConfirmar = async (pasos: ((s: SesionDePrueba) => Promise<Intento>)[]) => {
      let fin: string | null = null;
      await conAppDe(propia.base, m, async (s) => {
        for (const paso of pasos) acepta(await paso(s));
        fin = motivo(await s.confirmar());
      });
      return fin;
    };
    expect(await alConfirmar([anularTicket])).toBe("ticket_cuota_al_anular");
    expect(await alConfirmar([anularCobro])).toBe("cobro_de_cuota_sin_anular_el_ticket");
    expect(await alConfirmar([anularTicket, anularCobro])).toBeNull();
    await dueno.query("alter table ticket enable trigger user");
    const nuevo = await ticket();
    await conAppDe(propia.base, m, async (s) => {
      acepta(await cobrar(s, q, nuevo));
    });
  });

  it("la reversión frena con cuotas; sin ellas quita todo y se puede volver a aplicar", async () => {
    const leer = (archivo: string) => readFile(join(CARPETA_DE_MIGRACIONES, archivo), "utf8");
    const reversion = await leer("reversiones/0441_revertir_cuotas_de_abono.sql");
    const aparte = await crearBaseAparte(base as NonNullable<typeof base>);
    const c = new pg.Client({ connectionString: aparte.base.dueno });
    await c.connect();
    try {
      const existe = async () =>
        (
          await c.query<{ t: string | null }>(
            "select to_regclass('public.cuota_de_abono')::text as t",
          )
        ).rows[0]?.t;
      await c.query(reversion);
      expect(await existe()).toBeNull();
      await expect(c.query(reversion)).rejects.toMatchObject({ code: "55000" });
      await c.query(await leer("0441_cuotas_de_abono.sql"));
      expect(await existe()).toBe("cuota_de_abono");
    } finally {
      await c.end();
      await aparte.destruir();
    }
    await cuota(await abono(), "2027-01-01");
    await expect(dueno.query(reversion)).rejects.toMatchObject({ code: "55000" });
  });
});
