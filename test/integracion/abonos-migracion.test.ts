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
 * Migración 0440 (abonos; DEC-RES-193): SQL directo con el rol de la aplicación. Previene: cobrar dos veces el mismo mes a un cliente (también con dos pedidos a la vez), reescribir o borrar un
 * abono, darlo de baja dos veces, verlo desde otra empresa y una reversión que descarta datos.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });
const AHORA = "2027-01-01T12:00:00Z";

describe.skipIf(base === null)("migración 0440: abonos (SQL directo)", () => {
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

  const clienteYPlan = async () => ({
    parte: await crearParte(dueno, m),
    producto: await productoDeBase(dueno, m.empresa, { nombre: nombreUnico("Cuota") }),
  });
  type Pareja = Awaited<ReturnType<typeof clienteYPlan>>;

  const alta = (
    s: SesionDePrueba,
    p: Pareja,
    extra: Partial<{ desde: string; por: string; empresa: string; sucursal: string }> = {},
  ): Promise<Intento> =>
    s.intentar(
      `insert into abono (id, empresa_id, sucursal_id, parte_id, producto_id, desde_mes, creado_por, dado_de_alta_en)
       values ($1, $2, $3, $4, $5, $6, $7, $8) returning id`,
      [
        randomUUID(),
        extra.empresa ?? m.empresa,
        extra.sucursal ?? m.sucursal,
        p.parte,
        p.producto,
        extra.desde ?? "2027-01-01",
        extra.por ?? m.persona,
        AHORA,
      ],
    );
  const baja = (s: SesionDePrueba, id: string, hasta: string, version = 2): Promise<Intento> =>
    s.intentar(
      "update abono set hasta_mes = $2, baja_por = $3, baja_en = $4, version = $5 where id = $1",
      [id, hasta, m.persona, AHORA, version],
    );
  const idDe = (r: Intento): string => {
    acepta(r);
    return r.ok ? String(r.rows[0]?.["id"]) : "";
  };
  const motivo = (r: Intento) => (r.ok ? null : (r.restriccion ?? r.codigo));

  it("no hay dos abonos del mismo cliente y plan que cobren el mismo mes", async () => {
    const p = await clienteYPlan();
    await conAppDe(propia.base, m, async (s) => {
      const uno = idDe(await alta(s, p));
      expect(motivo(await alta(s, p, { desde: "2027-06-01" }))).toBe("abono_sin_mes_repetido");
      acepta(await baja(s, uno, "2027-03-01"));
      // Marzo ya lo cobra el que se dio de baja; abril, no.
      expect(motivo(await alta(s, p, { desde: "2027-03-01" }))).toBe("abono_sin_mes_repetido");
      acepta(await alta(s, p, { desde: "2027-04-01" }));
    });
  });

  it("un abono dado de baja antes de empezar no cobra ningún mes y deja cargar otro", async () => {
    const p = await clienteYPlan();
    await conAppDe(propia.base, m, async (s) => {
      const uno = idDe(await alta(s, p, { desde: "2027-05-01" }));
      acepta(await baja(s, uno, "2027-04-01"));
      acepta(await alta(s, p, { desde: "2027-05-01" }));
    });
  });

  it("dos altas a la vez del mismo cliente y plan: entra una sola", async () => {
    const p = await clienteYPlan();
    await conAppDe(propia.base, m, async (s1) => {
      await conAppDe(propia.base, m, async (s2) => {
        acepta(await alta(s1, p));
        const segunda = alta(s2, p);
        expect(await esperarBloqueo(dueno, s2.pid)).toBe(true);
        expect((await s1.confirmar()).ok).toBe(true);
        expect(motivo(await segunda)).toBe("abono_sin_mes_repetido");
      });
    });
  });

  it("no cambia, se da de baja una vez, de a una versión y sin borrar", async () => {
    const p = await clienteYPlan();
    await conAppDe(propia.base, m, async (s) => {
      const id = idDe(await alta(s, p));
      expect(motivo(await s.intentar("update abono set desde_mes = '2027-02-01'"))).toBe("42501");
      expect(motivo(await s.intentar("delete from abono where id = $1", [id]))).toBe("42501");
      expect(motivo(await baja(s, id, "2027-03-01", 5))).toBe("abono_version");
      acepta(await baja(s, id, "2027-03-01"));
      expect(motivo(await baja(s, id, "2027-08-01", 3))).toBe("abono_baja_unica");
    });
  });

  it("rechaza meses mal formados, otra persona y otra empresa", async () => {
    const p = await clienteYPlan();
    await conAppDe(propia.base, m, async (s) => {
      expect(motivo(await alta(s, p, { desde: "2027-01-02" }))).toBe("abono_meses_ck");
      expect(motivo(await alta(s, p, { por: otra.persona }))).toBe("abono_persona_del_contexto");
      expect(motivo(await alta(s, p, { sucursal: otra.sucursal }))).toBe("abono_sucursal_fkey");
      acepta(await alta(s, p));
      expect((await s.confirmar()).ok).toBe(true);
    });
    await conAppDe(propia.base, otra, async (s) => {
      const ve = await s.intentar("select id from abono where parte_id = $1", [p.parte]);
      expect(ve.ok && ve.rows).toEqual([]);
      const r = await alta(s, p, { empresa: m.empresa, por: otra.persona });
      expect(r.ok).toBe(false);
    });
  });

  it("la reversión frena con datos; sin datos quita la tabla y se puede volver a aplicar", async () => {
    const aparte = await crearBaseAparte(base as NonNullable<typeof base>);
    const c = new pg.Client({ connectionString: aparte.base.dueno });
    await c.connect();
    try {
      const leer = (archivo: string) => readFile(join(CARPETA_DE_MIGRACIONES, archivo), "utf8");
      const reversion = await leer("reversiones/0440_revertir_abonos.sql");
      const existe = async () =>
        (await c.query<{ t: string | null }>("select to_regclass('public.abono')::text as t"))
          .rows[0]?.t;
      await c.query(await leer("reversiones/0441_revertir_cuotas_de_abono.sql"));
      await c.query(reversion);
      expect(await existe()).toBeNull();
      await c.query(reversion).then(
        () => expect.unreachable("revertir sin la tabla tiene que avisar"),
        (error: unknown) => expect((error as { code?: string }).code).toBe("55000"),
      );
      await c.query(await leer("0440_abonos.sql"));
      expect(await existe()).toBe("abono");
    } finally {
      await c.end();
      await aparte.destruir();
    }
    const conDatos = await dueno.query<{ n: string }>("select count(*) as n from abono");
    expect(Number(conDatos.rows[0]?.n)).toBeGreaterThan(0);
    await dueno
      .query(
        await readFile(
          join(CARPETA_DE_MIGRACIONES, "reversiones/0440_revertir_abonos.sql"),
          "utf8",
        ),
      )
      .then(
        () => expect.unreachable("revertir con abonos tiene que frenar"),
        (error: unknown) => expect((error as { code?: string }).code).toBe("55000"),
      );
  });
});
