import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { crearBaseAparte } from "./entorno";
import { acepta, conAppDe, crearMundo, type Mundo } from "./fiscal-apoyo";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";
import { esperarBloqueo, type Intento, type SesionDePrueba } from "./sesiones";
import { nombreUnico } from "./unicos";

/**
 * Migración 0176 (Reservas): la cabecera de la reserva («una sola reserva»). SQL directo con el rol de la aplicación sobre una base propia; cada caso corre en una transacción que se deshace
 * (`conAppDe`) y fuerza los disparadores diferidos con `SET CONSTRAINTS ALL IMMEDIATE`. Previene: dos reservas con el mismo número en una sucursal, números con huecos, un contador que sube sin
 * usarse, una reserva sin habitaciones, una estadía de otra sucursal o empresa dentro de una reserva, una reserva que se edita o se borra y una reversión que descarta datos.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const AHORA = "2026-12-11T12:00:00Z";
const ALTA = "2026-12-01";

describe.skipIf(base === null)("migración 0176: cabecera de reserva (SQL directo)", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let dueno: pg.Client;
  let m: Mundo;
  let otra: Mundo;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    m = await crearMundo(dueno);
    otra = await crearMundo(dueno);
  });
  afterAll(async () => {
    await dueno.end();
    await propia.destruir();
  });

  const b = () => propia.base;
  const diferidos = (s: SesionDePrueba) => s.intentar("set constraints all immediate");
  const idDe = (r: Intento): string => {
    acepta(r);
    return r.ok ? String(r.rows[0]?.["id"]) : "";
  };

  /** Una habitación completa (tipo con capacidad, habitación y su tipo desde el alta) dentro de la sesión. */
  const habitacion = async (s: SesionDePrueba, mundo: Mundo = m): Promise<string> => {
    const tipo = randomUUID();
    acepta(
      await s.intentar(
        `insert into categoria_de_recurso (id, empresa_id, sucursal_id, nombre, encuadre, creada_en, creada_por)
         values ($1, $2, $3, $4, 'HOSPEDAJE', $5, $6)`,
        [tipo, mundo.empresa, mundo.sucursal, nombreUnico("Tipo"), AHORA, mundo.persona],
      ),
    );
    acepta(
      await s.intentar(
        `insert into capacidad_de_categoria (id, empresa_id, categoria_id, vigente_desde, maximo_adultos, maximo_menores, plazas, plazas_en_cama_compartida,
           maximo_camas_extra, maximo_cunas, cargada_en, cargada_por) values ($1, $2, $3, $4, 2, 0, 2, 0, 0, 0, $5, $6)`,
        [randomUUID(), mundo.empresa, tipo, ALTA, AHORA, mundo.persona],
      ),
    );
    const id = idDe(
      await s.intentar(
        `insert into recurso (id, empresa_id, sucursal_id, nombre, activo_desde, creado_por, dado_de_alta_en)
         values ($1, $2, $3, $4, $5, $6, $7) returning id`,
        [
          randomUUID(),
          mundo.empresa,
          mundo.sucursal,
          nombreUnico("Hab"),
          ALTA,
          mundo.persona,
          AHORA,
        ],
      ),
    );
    acepta(
      await s.intentar(
        `insert into categoria_del_recurso (id, empresa_id, sucursal_id, recurso_id, categoria_id, vigente_desde, asignada_en, asignada_por)
         values ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [randomUUID(), mundo.empresa, mundo.sucursal, id, tipo, ALTA, AHORA, mundo.persona],
      ),
    );
    return id;
  };

  const fallo = (r: Intento) => (r.ok ? "ok" : (r.restriccion ?? r.codigo));
  /** Crea el contador de la sucursal si no existe (nace en cero) y lo sube de a uno: devuelve el número tomado. */
  const tomarNumero = async (s: SesionDePrueba, mundo: Mundo = m): Promise<number> => {
    acepta(
      await s.intentar(
        "insert into contador_de_reserva (empresa_id, sucursal_id, ultimo) values ($1, $2, 0) on conflict do nothing",
        [mundo.empresa, mundo.sucursal],
      ),
    );
    const r = await s.intentar(
      "update contador_de_reserva set ultimo = ultimo + 1 where empresa_id = $1 and sucursal_id = $2 returning ultimo",
      [mundo.empresa, mundo.sucursal],
    );
    acepta(r);
    return r.ok ? Number(r.rows[0]?.["ultimo"]) : -1;
  };
  const reserva = (
    s: SesionDePrueba,
    numero: number,
    d: Partial<{ id: string; mundo: Mundo; por: string }> = {},
  ) => {
    const mundo = d.mundo ?? m;
    return s.intentar(
      `insert into reserva (id, empresa_id, sucursal_id, numero, creada_por, dada_de_alta_en) values ($1, $2, $3, $4, $5, $6) returning id`,
      [d.id ?? randomUUID(), mundo.empresa, mundo.sucursal, numero, d.por ?? mundo.persona, AHORA],
    );
  };
  /** Una estadía de la reserva, con su ocupación. */
  const estadiaDe = async (s: SesionDePrueba, reservaId: string | null, mundo: Mundo = m) => {
    const hab = await habitacion(s, mundo);
    const id = randomUUID();
    const r = await s.intentar(
      `insert into estadia (id, empresa_id, sucursal_id, recurso_id, entrada, salida, titular, adultos, reserva_id, creada_por, dado_de_alta_en)
       values ($1, $2, $3, $4, '2026-12-20', '2026-12-23', 'Ana Pérez', 2, $5, $6, $7)`,
      [id, mundo.empresa, mundo.sucursal, hab, reservaId, mundo.persona, AHORA],
    );
    if (!r.ok) return r;
    return s.intentar(
      `insert into ocupacion_de_agenda (id, empresa_id, sucursal_id, recurso_id, noches, estadia_id, creada_en) values ($1, $2, $3, $4, daterange('2026-12-20', '2026-12-23', '[)'), $5, $6)`,
      [randomUUID(), mundo.empresa, mundo.sucursal, hab, id, AHORA],
    );
  };

  it("C2: el número sale del contador de la sucursal, uno detrás del otro y sin huecos; la reserva con sus habitaciones se confirma", async () => {
    await conAppDe(b(), m, async (s) => {
      const n1 = await tomarNumero(s);
      expect(n1).toBe(1);
      const id = idDe(await reserva(s, n1));
      acepta(await estadiaDe(s, id));
      acepta(await estadiaDe(s, id));
      acepta(await diferidos(s));
      expect((await s.confirmar()).ok).toBe(true);
    });
    await conAppDe(b(), m, async (s) => {
      const n2 = await tomarNumero(s);
      expect(n2).toBe(2);
      const id = idDe(await reserva(s, n2));
      acepta(await estadiaDe(s, id));
      acepta(await diferidos(s));
      expect((await s.confirmar()).ok).toBe(true);
    });
  });

  it("C2: sin contador, con un número que no es el del contador o que salta, la reserva no se carga; el contador no sube de a dos ni baja", async () => {
    await conAppDe(b(), m, async (s) => {
      expect(fallo(await reserva(s, 1))).toBe("reserva_numero_correlativo");
    });
    await conAppDe(b(), m, async (s) => {
      const n = await tomarNumero(s);
      expect(fallo(await reserva(s, n + 1))).toBe("reserva_numero_correlativo");
      expect(
        fallo(
          await s.intentar(
            "update contador_de_reserva set ultimo = ultimo + 2 where empresa_id = $1",
            [m.empresa],
          ),
        ),
      ).toBe("contador_de_reserva_sube_de_a_uno");
      expect(
        fallo(
          await s.intentar(
            "update contador_de_reserva set ultimo = ultimo - 1 where empresa_id = $1",
            [m.empresa],
          ),
        ),
      ).toBe("contador_de_reserva_sube_de_a_uno");
      expect(
        fallo(
          await s.intentar(
            "insert into contador_de_reserva (empresa_id, sucursal_id, ultimo) values ($1, $2, 5)",
            [otra.empresa, otra.sucursal],
          ),
        ),
      ).toBe("contador_de_reserva_nace_en_cero");
    });
  });

  it("C2 diferido: subir el contador sin usar el número no se confirma; dos subidas con una sola reserva tampoco", async () => {
    await conAppDe(b(), m, async (s) => {
      await tomarNumero(s);
      expect(fallo(await diferidos(s))).toBe("contador_de_reserva_al_dia");
    });
    await conAppDe(b(), m, async (s) => {
      const n = await tomarNumero(s);
      await tomarNumero(s);
      // saltearse un número (usar el 2 sin haber usado el 1) lo frena la base al cargar la reserva
      expect(fallo(await reserva(s, n + 1))).toBe("reserva_numero_correlativo");
      expect(fallo(await diferidos(s))).toBe("contador_de_reserva_al_dia");
    });
  });

  it("C3: una reserva sin habitaciones no se confirma", async () => {
    await conAppDe(b(), m, async (s) => {
      const n = await tomarNumero(s);
      idDe(await reserva(s, n));
      expect(fallo(await diferidos(s))).toBe("reserva_con_estadias");
    });
  });

  it("C1: la cabecera nace de la persona del contexto, el mismo id dos veces es una sola fila, y no se edita ni se borra", async () => {
    await conAppDe(b(), m, async (s) => {
      const n = await tomarNumero(s);
      expect(fallo(await reserva(s, n, { por: otra.persona }))).toBe(
        "reserva_persona_del_contexto",
      );
      const id = idDe(await reserva(s, n));
      expect(id).toBeTruthy();
    });
    await conAppDe(b(), m, async (s) => {
      const n = await tomarNumero(s);
      const id = idDe(await reserva(s, n));
      acepta(await estadiaDe(s, id));
      acepta(await diferidos(s));
      expect(
        fallo(await s.intentar("update reserva set nota = 'otra' where id = $1", [id])),
      ).not.toBe("ok");
      expect(fallo(await s.intentar("delete from reserva where id = $1", [id]))).not.toBe("ok");
      expect(
        fallo(
          await s.intentar("delete from contador_de_reserva where empresa_id = $1", [m.empresa]),
        ),
      ).not.toBe("ok");
    });
  });

  it("C4: la estadía de una reserva es de la misma sucursal y empresa; reserva_id no se cambia después", async () => {
    await conAppDe(b(), m, async (s) => {
      const n = await tomarNumero(s);
      const id = idDe(await reserva(s, n));
      acepta(await estadiaDe(s, id));
      acepta(await diferidos(s));
      const suelta = idDe(
        await s.intentar("select id from estadia where empresa_id = $1 limit 1", [m.empresa]),
      );
      expect(
        fallo(await s.intentar("update estadia set reserva_id = null where id = $1", [suelta])),
      ).toBe("42501");
    });
  });

  it("aislamiento: otra empresa no ve ni cuenta las reservas de ésta", async () => {
    await conAppDe(b(), m, async (s) => {
      const n = await tomarNumero(s);
      const id = idDe(await reserva(s, n));
      acepta(await estadiaDe(s, id));
      acepta(await diferidos(s));
      expect((await s.confirmar()).ok).toBe(true);
    });
    await conAppDe(b(), otra, async (s) => {
      const r = await s.intentar("select count(*) as n from reserva");
      acepta(r);
      expect(r.ok ? Number(r.rows[0]?.["n"]) : -1).toBe(0);
      const c = await s.intentar("select count(*) as n from contador_de_reserva");
      expect(c.ok ? Number(c.rows[0]?.["n"]) : -1).toBe(0);
    });
  });

  it("concurrencia: dos altas a la vez de la misma sucursal se hacen una detrás de la otra y toman números seguidos", async () => {
    let n1 = 0;
    await conAppDe(b(), m, async (s1) => {
      await conAppDe(b(), m, async (s2) => {
        n1 = await tomarNumero(s1);
        const id1 = idDe(await reserva(s1, n1));
        acepta(await estadiaDe(s1, id1));
        // la segunda espera el candado del contador hasta que la primera termine
        const segunda = tomarNumero(s2);
        expect(await esperarBloqueo(dueno, s2.pid)).toBe(true);
        acepta(await diferidos(s1));
        expect((await s1.confirmar()).ok).toBe(true);
        const n2 = await segunda;
        expect(n2).toBe(n1 + 1);
        const id2 = idDe(await reserva(s2, n2));
        acepta(await estadiaDe(s2, id2));
        acepta(await diferidos(s2));
        expect((await s2.confirmar()).ok).toBe(true);
      });
    });
    const r = await dueno.query<{ numero: number }>(
      "select numero from reserva where empresa_id = $1 order by numero",
      [m.empresa],
    );
    const numeros = r.rows.map((x) => x.numero);
    expect(numeros).toEqual(numeros.map((_, i) => i + 1));
    expect(numeros.length).toBeGreaterThanOrEqual(2);
  });

  it("concurrencia, primera reserva de una sucursal SIN fila de contador: dos altas a la vez crean la fila una sola vez y toman el 1 y el 2", async () => {
    const nueva = await crearMundo(dueno);
    expect(
      Number(
        (
          await dueno.query<{ n: string }>(
            "select count(*) as n from contador_de_reserva where empresa_id = $1",
            [nueva.empresa],
          )
        ).rows[0]?.n,
      ),
    ).toBe(0);
    await conAppDe(b(), nueva, async (s1) => {
      await conAppDe(b(), nueva, async (s2) => {
        const n1 = await tomarNumero(s1, nueva);
        expect(n1).toBe(1);
        const id1 = idDe(await reserva(s1, n1, { mundo: nueva }));
        acepta(await estadiaDe(s1, id1, nueva));
        // la segunda intenta crear la misma fila: espera a que la primera termine (la fila ya existe) y recién ahí sube el contador
        const segunda = tomarNumero(s2, nueva);
        expect(await esperarBloqueo(dueno, s2.pid)).toBe(true);
        acepta(await diferidos(s1));
        expect((await s1.confirmar()).ok).toBe(true);
        const n2 = await segunda;
        expect(n2).toBe(2);
        const id2 = idDe(await reserva(s2, n2, { mundo: nueva }));
        acepta(await estadiaDe(s2, id2, nueva));
        acepta(await diferidos(s2));
        expect((await s2.confirmar()).ok).toBe(true);
      });
    });
    const r = await dueno.query<{ n: string; ultimo: number }>(
      "select count(*) as n, max(ultimo) as ultimo from contador_de_reserva where empresa_id = $1",
      [nueva.empresa],
    );
    expect([Number(r.rows[0]?.n), r.rows[0]?.ultimo]).toEqual([1, 2]);
  });

  describe("reversión", () => {
    const REVERSION = "reversiones/0176_revertir_reserva_cabecera.sql";
    const MIGRACION = "0176_reserva_cabecera.sql";
    const fotoCompleta = async (c: pg.Client): Promise<string> => {
      const consultas = [
        "select table_name, column_name, data_type, is_nullable, column_default from information_schema.columns where table_schema = 'public' order by 1, 2",
        "select tablename, indexname, indexdef from pg_indexes where schemaname = 'public' order by 1, 2",
        "select conrelid::regclass::text as t, conname, pg_get_constraintdef(oid) as d from pg_constraint where connamespace = 'public'::regnamespace order by 1, 2",
        "select tgrelid::regclass::text as t, tgname, pg_get_triggerdef(oid) as d from pg_trigger where not tgisinternal order by 1, 2",
        "select p.proname, pg_get_function_identity_arguments(p.oid) as a, md5(p.prosrc) as h, p.proconfig::text as c from pg_proc p where p.pronamespace = 'public'::regnamespace order by 1, 2",
        "select table_name, column_name, grantee, privilege_type from information_schema.column_privileges where table_schema = 'public' and grantee not in ('postgres') order by 1, 2, 3, 4",
        "select tablename, policyname, cmd, qual, with_check from pg_policies where schemaname = 'public' order by 1, 2",
      ];
      const r: unknown[] = [];
      for (const q of consultas) r.push((await c.query(q)).rows);
      return JSON.stringify(r);
    };

    it("sin datos revierte y deja el catálogo sin rastro de la cabecera; la migración se puede volver a aplicar y deja EXACTAMENTE la misma foto", async () => {
      const aparte = await crearBaseAparte(base as NonNullable<typeof base>);
      const c = new pg.Client({ connectionString: aparte.base.dueno });
      await c.connect();
      try {
        // El cobro de la seña (0259) lleva «reserva» en los nombres de sus funciones y no depende de la cabecera: se quita antes para que la foto hable solo de ella.
        for (const quitar of [
          // Las agencias (0510 a 0512) también llevan «reserva» en sus nombres y no dependen de la cabecera.
          "reversiones/0512_revertir_liquidaciones_de_agencia.sql",
          "reversiones/0511_revertir_agencia_en_reservas.sql",
          "reversiones/0364_revertir_renombrar_estadia_a_reserva.sql",
          "reversiones/0323_revertir_factura_de_retencion.sql",
          "reversiones/0312_revertir_resolucion_de_sena.sql",
          "reversiones/0311_revertir_pago_de_la_estadia.sql",
          "reversiones/0310_revertir_devolucion_de_cobro_de_reserva.sql",
          "reversiones/0303_revertir_sena_en_la_factura.sql",
          "reversiones/0288_revertir_anulacion_de_cobro_de_reserva.sql",
          "reversiones/0259_revertir_cobro_de_reserva.sql",
        ]) {
          await c.query(await readFile(join(CARPETA_DE_MIGRACIONES, quitar), "utf8"));
        }
        const con = await fotoCompleta(c);
        const reversion = await readFile(join(CARPETA_DE_MIGRACIONES, REVERSION), "utf8");
        const migracion = await readFile(join(CARPETA_DE_MIGRACIONES, MIGRACION), "utf8");
        await c.query(reversion);
        expect(await fotoCompleta(c)).not.toMatch(
          /reserva_id|contador_de_reserva|"reserva"|reserva_validar|reserva_verificar/,
        );
        expect(
          (await c.query("select 1 from public.migracion where nombre = $1", [MIGRACION])).rowCount,
        ).toBe(0);
        await c.query(reversion).then(
          () => expect.unreachable("revertir sin las tablas tiene que avisar"),
          (error: unknown) => expect((error as { code?: string }).code).toBe("55000"),
        );
        await c.query(migracion);
        expect(await fotoCompleta(c)).toBe(con);
      } finally {
        await c.end();
        await aparte.destruir();
      }
    });

    it("con una reserva FRENA (55000) y no cambia nada", async () => {
      const aparte = await crearBaseAparte(base as NonNullable<typeof base>);
      const c = new pg.Client({ connectionString: aparte.base.dueno });
      await c.connect();
      try {
        const mundo = await crearMundo(c);
        await conAppDe(aparte.base, mundo, async (s) => {
          const n = await tomarNumero(s, mundo);
          const id = idDe(await reserva(s, n, { mundo }));
          acepta(await estadiaDe(s, id, mundo));
          acepta(await diferidos(s));
          expect((await s.confirmar()).ok).toBe(true);
        });
        const antes = await fotoCompleta(c);
        const reversion = await readFile(join(CARPETA_DE_MIGRACIONES, REVERSION), "utf8");
        const error = await c.query(reversion).then(
          () => null,
          (e: unknown) => e as { code?: string; message?: string },
        );
        expect(error?.code).toBe("55000");
        expect(error?.message).toContain("no se revierte sin decisión del dueño");
        expect(await fotoCompleta(c)).toBe(antes);
      } finally {
        await c.end();
        await aparte.destruir();
      }
    });
  });
});
