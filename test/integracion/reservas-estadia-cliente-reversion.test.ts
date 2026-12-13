import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { describe, expect, inject, it, vi } from "vitest";
import { empresaId, personaId } from "../../src/primitivas/identificadores/marca";
import { comoEmpresa, crearBaseAparte } from "./entorno";
import { acepta, conAppDe, crearMundo } from "./fiscal-apoyo";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";
import {
  ANONIMIZAR_PARTE,
  ANONIMIZAR,
  cerrarEstadia,
  crearEstadia,
  crearParte,
  fallo,
} from "./reservas-estadia-cliente-apoyo";
import { esperarBloqueo, SesionDePrueba } from "./sesiones";

/**
 * Migración 0178: la reversión (frena con datos, sin datos deja el catálogo como antes y se puede volver a aplicar) y la concurrencia del vínculo (dos sesiones, un solo cliente). Previene: una
 * reversión que descarta el rastro de a qué cliente pertenece una estadía y dos vínculos distintos que se pisan en paralelo.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const REVERSION = "reversiones/0178_revertir_estadia_cliente_y_anonimizacion.sql";
const MIGRACION = "0178_estadia_cliente_y_anonimizacion.sql";

const fotoCompleta = async (c: pg.Client): Promise<string> => {
  const consultas = [
    "select table_name, column_name, data_type, is_nullable, column_default from information_schema.columns where table_schema = 'public' order by 1, 2",
    "select tablename, indexname, indexdef from pg_indexes where schemaname = 'public' order by 1, 2",
    "select conrelid::regclass::text as t, conname, pg_get_constraintdef(oid) as d from pg_constraint where connamespace = 'public'::regnamespace order by 1, 2",
    "select tgrelid::regclass::text as t, tgname, pg_get_triggerdef(oid) as d from pg_trigger where not tgisinternal order by 1, 2",
    "select p.proname, pg_get_function_identity_arguments(p.oid) as a, md5(p.prosrc) as h, p.proconfig::text as c from pg_proc p where p.pronamespace = 'public'::regnamespace order by 1, 2",
    "select table_name, column_name, grantee, privilege_type from information_schema.column_privileges where table_schema = 'public' and grantee not in ('postgres') order by 1, 2, 3, 4",
  ];
  const r: unknown[] = [];
  for (const q of consultas) r.push((await c.query(q)).rows);
  return JSON.stringify(r);
};

describe.skipIf(base === null)("migración 0178: reversión y concurrencia", () => {
  /** Una base propia con una empresa y una estadía FINALIZADA; con `vinculada` se la vincula (y se anonimiza). Todo confirmado. */
  const montar = async (vinculada: boolean) => {
    const aparte = await crearBaseAparte(base as NonNullable<typeof base>);
    const c = new pg.Client({ connectionString: aparte.base.dueno });
    await c.connect();
    const mundo = await crearMundo(c);
    const parte = await crearParte(c, mundo);
    const id = await conAppDe(aparte.base, mundo, async (s) => {
      const id = await crearEstadia(s, mundo);
      await cerrarEstadia(s, mundo, id, "FINALIZADA");
      if (vinculada) {
        acepta(await s.intentar("update estadia set parte_id = $2 where id = $1", [id, parte]));
        acepta(await s.intentar(ANONIMIZAR, [id]));
      }
      acepta(await s.intentar("set constraints all immediate"));
      expect((await s.confirmar()).ok).toBe(true);
      return id;
    });
    return { aparte, c, mundo, id };
  };

  it("con una estadía vinculada o anonimizada FRENA (55000) y no cambia nada", async () => {
    const { aparte, c } = await montar(true);
    try {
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

  it("sin datos vinculados revierte (columnas, índice y restricciones fuera, disparador de 0175), avisa si se repite y la migración se puede volver a aplicar con la misma foto", async () => {
    const { aparte, c, mundo, id } = await montar(false);
    try {
      const con = await fotoCompleta(c);
      const reversion = await readFile(join(CARPETA_DE_MIGRACIONES, REVERSION), "utf8");
      const migracion = await readFile(join(CARPETA_DE_MIGRACIONES, MIGRACION), "utf8");
      await c.query(reversion);
      const rastro = await c.query(
        `select 1 from information_schema.columns where table_name = 'estadia' and column_name in ('parte_id', 'anonimizada_en')
         union all select 1 from pg_indexes where indexname = 'estadia_parte_idx'
         union all select 1 from pg_constraint where conname in ('estadia_parte_fkey', 'estadia_anonimizada_ck')`,
      );
      expect(rastro.rowCount).toBe(0);
      expect(
        (await c.query("select 1 from public.migracion where nombre = $1", [MIGRACION])).rowCount,
      ).toBe(0);
      await conAppDe(aparte.base, mundo, async (s) => {
        // el disparador volvió al de 0175: lo cerrado no cambia y el vínculo ya no existe
        expect(
          fallo(await s.intentar("update estadia set titular = 'X' where id = $1", [id])),
        ).toBe("estadia_cerrada");
        const r = await s.intentar("update estadia set parte_id = null where id = $1", [id]);
        expect(r.ok ? "ok" : r.codigo).toBe("42703");
      });
      await c.query(reversion).then(
        () => expect.unreachable("revertir dos veces tiene que avisar"),
        (error: unknown) => expect((error as { code?: string }).code).toBe("55000"),
      );
      await c.query(migracion);
      expect(await fotoCompleta(c)).toBe(con);
    } finally {
      await c.end();
      await aparte.destruir();
    }
  });

  it("concurrencia: dos sesiones vinculan la MISMA estadía con clientes distintos; gana una, la otra falla y queda un solo cliente; repetir el mismo cliente es un cambio nulo", async () => {
    const { aparte, c, mundo } = await montar(false);
    try {
      // una estadía confirmada (no cerrada) para que repetir el mismo cliente se vea como cambio nulo
      const abierta = await conAppDe(aparte.base, mundo, async (s) => {
        const nueva = await crearEstadia(s, mundo);
        acepta(await s.intentar("set constraints all immediate"));
        expect((await s.confirmar()).ok).toBe(true);
        return nueva;
      });
      const a = await crearParte(c, mundo);
      const b = await crearParte(c, mundo);
      const ctx = comoEmpresa(empresaId(mundo.empresa), personaId(mundo.persona));
      const s1 = await SesionDePrueba.abrir(aparte.base, "pedernal_app", ctx);
      const s2 = await SesionDePrueba.abrir(aparte.base, "pedernal_app", ctx);
      try {
        const sql = "update estadia set parte_id = $2 where id = $1";
        acepta(await s1.intentar(sql, [abierta, a]));
        const segunda = s2.directo(sql, [abierta, b]);
        expect(await esperarBloqueo(c, s2.pid)).toBe(true);
        expect((await s1.confirmar()).ok).toBe(true);
        expect(fallo(await segunda)).toBe("estadia_cliente_fijo");
      } finally {
        await s1.cerrar();
        await s2.cerrar();
      }
      const r = await c.query<{ parte_id: string }>("select parte_id from estadia where id = $1", [
        abierta,
      ]);
      expect(r.rows.map((f) => f.parte_id)).toEqual([a]);
      // Acordado: la fijeza no distingue reintentos; repetir el MISMO cliente no cambia nada (cambio nulo) y el que quiera otro cliente falla.
      await conAppDe(aparte.base, mundo, async (s) => {
        acepta(await s.intentar("update estadia set parte_id = $2 where id = $1", [abierta, a]));
        expect(
          fallo(await s.intentar("update estadia set parte_id = $2 where id = $1", [abierta, b])),
        ).toBe("estadia_cliente_fijo");
      });
    } finally {
      await c.end();
      await aparte.destruir();
    }
  });
  it("carrera vincular vs anonimizar: si el vínculo va primero, la anonimización espera y lo ve; si la anonimización va primero, el vínculo espera y se rechaza", async () => {
    const { aparte, c, mundo } = await montar(false);
    const c2 = new pg.Client({ connectionString: aparte.base.dueno });
    await c2.connect();
    try {
      const abierta = await conAppDe(aparte.base, mundo, async (s) => {
        const nueva = await crearEstadia(s, mundo);
        acepta(await s.intentar("set constraints all immediate"));
        expect((await s.confirmar()).ok).toBe(true);
        return nueva;
      });
      const otraAbierta = await conAppDe(aparte.base, mundo, async (s) => {
        const nueva = await crearEstadia(s, mundo);
        acepta(await s.intentar("set constraints all immediate"));
        expect((await s.confirmar()).ok).toBe(true);
        return nueva;
      });
      const ctx = comoEmpresa(empresaId(mundo.empresa), personaId(mundo.persona));
      const vincular = "update estadia set parte_id = $2 where id = $1";

      // 1) El vínculo va primero: la anonimización (que bloquea la parte) espera a que termine y la parte queda anonimizada con la estadía YA vinculada (el paso de Reservas la vacía).
      const primera = await crearParte(c, mundo);
      const s1 = await SesionDePrueba.abrir(aparte.base, "pedernal_app", ctx);
      try {
        acepta(await s1.intentar(vincular, [abierta, primera]));
        await c.query("begin");
        const pid = Number(
          (await c.query<{ pid: number }>("select pg_backend_pid() as pid")).rows[0]?.pid,
        );
        const anonimiza = c.query(ANONIMIZAR_PARTE, [primera]);
        expect(await esperarBloqueo(c2, pid)).toBe(true);
        expect((await s1.confirmar()).ok).toBe(true);
        await anonimiza;
        await c.query("commit");
      } finally {
        await s1.cerrar();
      }
      const a = await c.query<{ parte_id: string | null }>(
        "select parte_id from estadia where id = $1",
        [abierta],
      );
      expect(a.rows[0]?.parte_id).toBe(primera);

      // 2) La anonimización va primero: el vínculo espera, ve la parte anonimizada y se rechaza.
      const segunda = await crearParte(c, mundo);
      const s2 = await SesionDePrueba.abrir(aparte.base, "pedernal_app", ctx);
      try {
        await c.query("begin");
        await c.query(ANONIMIZAR_PARTE, [segunda]);
        const enlace = s2.directo(vincular, [otraAbierta, segunda]);
        expect(await esperarBloqueo(c2, s2.pid)).toBe(true);
        await c.query("commit");
        expect(fallo(await enlace)).toBe("estadia_cliente_anonimizado");
      } finally {
        await s2.cerrar();
      }
      const b = await c.query<{ parte_id: string | null }>(
        "select parte_id from estadia where id = $1",
        [otraAbierta],
      );
      expect(b.rows[0]?.parte_id).toBeNull();
    } finally {
      await c2.end();
      await c.end();
      await aparte.destruir();
    }
  });
});
