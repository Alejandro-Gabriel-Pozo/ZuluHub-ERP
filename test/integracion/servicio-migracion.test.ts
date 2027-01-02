import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { crearBaseAparte } from "./entorno";
import { acepta, conAppDe, crearMundo, type Mundo } from "./fiscal-apoyo";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";
import type { Intento } from "./sesiones";
import type { SesionDePrueba } from "./sesiones";

/**
 * Migración 0119 (SAL-SRV): el servicio de la sucursal. SQL directo con el rol de la aplicación sobre una base propia con todas las migraciones; cada caso corre en una transacción que se
 * deshace (`conAppDe`), salvo la reversión, que usa una base aparte. Previene: dos servicios abiertos en una sucursal, un servicio que se reabre o se edita, que lo abra o lo cierre quien no es
 * la persona del contexto, que se vea o se escriba desde otra empresa, una cuenta o un ticket con el servicio de otra sucursal, cerrar con mesas abiertas, y una reversión que borra servicios.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const FECHA = "2026-11-30";
const AHORA = "2026-11-30T20:00:00Z";

describe.skipIf(base === null)("migración 0119: el servicio de la sucursal (SQL directo)", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let dueno: pg.Client;
  let m: Mundo;
  let otra: Mundo;
  let sucursalB = "";

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    m = await crearMundo(dueno);
    otra = await crearMundo(dueno);
    sucursalB = (
      await dueno.query<{ id: string }>(
        "insert into sucursal (empresa_id, nombre) values ($1, 'Norte') returning id",
        [m.empresa],
      )
    ).rows[0]?.id as string;
  });
  afterAll(async () => {
    await dueno.end();
    await propia.destruir();
  });

  const b = () => propia.base;
  const abrir = (
    s: SesionDePrueba,
    d: Partial<{ id: string; sucursal: string; numero: number; por: string; empresa: string }> = {},
  ): Promise<Intento> =>
    s.intentar(
      `insert into servicio_de_sucursal (id, empresa_id, sucursal_id, fecha_negocio, numero, abierto_en, abierto_por)
       values ($1, $2, $3, $4, $5, $6, $7) returning id`,
      [
        d.id ?? randomUUID(),
        d.empresa ?? m.empresa,
        d.sucursal ?? m.sucursal,
        FECHA,
        d.numero ?? 1,
        AHORA,
        d.por ?? m.persona,
      ],
    );
  const cerrar = (s: SesionDePrueba, id: string, por: string = m.persona): Promise<Intento> =>
    s.intentar(
      `update servicio_de_sucursal set estado = 'CERRADO', cerrado_en = $2, cerrado_por = $3 where id = $1 returning id`,
      [id, "2026-11-30T23:00:00Z", por],
    );
  const idDe = (r: Intento): string => {
    acepta(r);
    return r.ok ? String(r.rows[0]?.["id"]) : "";
  };

  it("un servicio nace ABIERTO por la persona del contexto y la aplicación lo lee", async () => {
    await conAppDe(b(), m, async (s) => {
      const id = idDe(await abrir(s));
      const lectura = await s.intentar(
        "select estado, numero, abierto_por from servicio_de_sucursal where id = $1",
        [id],
      );
      acepta(lectura);
      expect(lectura.ok && lectura.rows[0]).toEqual({
        estado: "ABIERTO",
        numero: 1,
        abierto_por: m.persona,
      });
    });
  });

  it("a lo sumo UN servicio abierto por sucursal (servicio_un_abierto_uk); cerrado el primero entra el segundo; otra sucursal no choca", async () => {
    await conAppDe(b(), m, async (s) => {
      acepta(await abrir(s));
      const segundo = await abrir(s, { numero: 2 });
      expect(!segundo.ok && segundo.restriccion).toBe("servicio_un_abierto_uk");
    });
    await conAppDe(b(), m, async (s) => {
      const primero = idDe(await abrir(s));
      acepta(await cerrar(s, primero));
      acepta(await abrir(s, { numero: 2 }));
      acepta(await abrir(s, { sucursal: sucursalB, numero: 1 }));
    });
  });

  it("el número se repite dentro de la jornada solo si está cerrado el otro: servicio_numero_uk", async () => {
    await conAppDe(b(), m, async (s) => {
      const primero = idDe(await abrir(s));
      acepta(await cerrar(s, primero));
      const repetido = await abrir(s, { numero: 1 });
      expect(!repetido.ok && repetido.restriccion).toBe("servicio_numero_uk");
    });
  });

  it("no se abre a nombre de otra persona ni ya cerrado, ni con un número fuera de rango", async () => {
    await conAppDe(b(), m, async (s) => {
      const ajeno = await abrir(s, { por: otra.persona });
      expect(!ajeno.ok && ajeno.restriccion).toBe("servicio_persona_del_contexto");
    });
    await conAppDe(b(), m, async (s) => {
      const cerrado = await s.intentar(
        `insert into servicio_de_sucursal (id, empresa_id, sucursal_id, fecha_negocio, numero, estado, abierto_en, abierto_por, cerrado_en, cerrado_por)
         values ($1, $2, $3, $4, 1, 'CERRADO', $5, $6, $5, $6)`,
        [randomUUID(), m.empresa, m.sucursal, FECHA, AHORA, m.persona],
      );
      // La aplicación ni siquiera puede escribir `estado` ni las marcas de cierre al insertar: nace ABIERTO.
      expect(!cerrado.ok && cerrado.codigo).toBe("42501");
    });
    await conAppDe(b(), m, async (s) => {
      const fuera = await abrir(s, { numero: 100 });
      expect(!fuera.ok && fuera.restriccion).toBe("servicio_numero_ck");
    });
  });

  it("solo se cierra: lo cierra la persona del contexto, no se reabre, no se edita y nada se borra (ni el dueño de la base)", async () => {
    await conAppDe(b(), m, async (s) => {
      const id = idDe(await abrir(s));
      const ajeno = await cerrar(s, id, otra.persona);
      expect(!ajeno.ok && ajeno.restriccion).toBe("servicio_persona_del_contexto");
    });
    await conAppDe(b(), m, async (s) => {
      const id = idDe(await abrir(s));
      acepta(await cerrar(s, id));
      const reabrir = await s.intentar(
        "update servicio_de_sucursal set estado = 'ABIERTO', cerrado_en = null, cerrado_por = null where id = $1",
        [id],
      );
      expect(reabrir.ok).toBe(false);
      // La aplicación no tiene UPDATE sobre el número ni sobre quién lo abrió.
      const numero = await s.intentar("update servicio_de_sucursal set numero = 9 where id = $1", [
        id,
      ]);
      expect(!numero.ok && numero.codigo).toBe("42501");
      const borrar = await s.intentar("delete from servicio_de_sucursal where id = $1", [id]);
      expect(borrar.ok).toBe(false);
    });
  });

  it("el dueño de la base tampoco borra, vacía, cambia la identidad ni reabre", async () => {
    const cliente = new pg.Client({ connectionString: propia.base.dueno });
    await cliente.connect();
    try {
      await cliente.query("begin");
      // Sin contexto firmado, `app_persona_id()` es nulo: el alta se rechaza. Se inserta con el disparador de alta desactivado solo para armar la fila.
      await cliente.query("alter table servicio_de_sucursal disable trigger servicio_alta");
      const id = randomUUID();
      await cliente.query(
        `insert into servicio_de_sucursal (id, empresa_id, sucursal_id, fecha_negocio, numero, abierto_en, abierto_por)
         values ($1, $2, $3, '2026-10-02', 1, $4, $5)`,
        [id, m.empresa, m.sucursal, AHORA, m.persona],
      );
      await cliente.query("alter table servicio_de_sucursal enable trigger servicio_alta");
      const intentar = async (texto: string, parametros: unknown[] = []) => {
        await cliente.query("savepoint x");
        const r = await cliente.query(texto, parametros).then(
          () => null,
          (error: unknown) => error as { message?: string; constraint?: string },
        );
        await cliente.query("rollback to savepoint x");
        return r;
      };
      expect(
        (await intentar("delete from servicio_de_sucursal where id = $1", [id]))?.message,
      ).toContain("un servicio no se borra");
      // Vaciar la tabla también falla (la clave foránea de la cuenta y el ticket, o el disparador, lo frenan).
      expect(await intentar("truncate servicio_de_sucursal")).not.toBeNull();
      expect(
        (await intentar("update servicio_de_sucursal set numero = 2 where id = $1", [id]))
          ?.constraint,
      ).toBe("servicio_inmutable");
      await cliente.query("rollback");
    } finally {
      await cliente.end();
    }
  });

  it("cerrar con una cuenta de mesa abierta en la sucursal se rechaza en la base (servicio_cierre_sin_mesas); sin mesas, cierra", async () => {
    await conAppDe(b(), m, async (s) => {
      const id = idDe(await abrir(s));
      acepta(
        await s.intentar(
          `insert into cuenta_consumo (id, empresa_id, sucursal_id, ancla_tipo, ancla_id, etiqueta, abierta_por, abierta_en)
           values ($1, $2, $3, 'salon.prueba', $4, 'Mesa 1', $5, $6)`,
          [randomUUID(), m.empresa, m.sucursal, randomUUID(), m.persona, AHORA],
        ),
      );
      const cierre = await cerrar(s, id);
      expect(!cierre.ok && cierre.restriccion).toBe("servicio_cierre_sin_mesas");
    });
    await conAppDe(b(), m, async (s) => {
      const id = idDe(await abrir(s));
      // Una cuenta de mostrador (sin ancla) no impide cerrar.
      acepta(
        await s.intentar(
          `insert into cuenta_consumo (id, empresa_id, sucursal_id, abierta_por, abierta_en) values ($1, $2, $3, $4, $5)`,
          [randomUUID(), m.empresa, m.sucursal, m.persona, AHORA],
        ),
      );
      acepta(await cerrar(s, id));
    });
  });

  it("la cuenta solo cita el servicio de SU sucursal y de su empresa (clave foránea compuesta)", async () => {
    await conAppDe(b(), m, async (s) => {
      const id = idDe(await abrir(s));
      const deOtraSucursal = await s.intentar(
        `insert into cuenta_consumo (id, empresa_id, sucursal_id, servicio_id, abierta_por, abierta_en) values ($1, $2, $3, $4, $5, $6)`,
        [randomUUID(), m.empresa, sucursalB, id, m.persona, AHORA],
      );
      expect(!deOtraSucursal.ok && deOtraSucursal.restriccion).toBe("cuenta_servicio_fkey");
      acepta(
        await s.intentar(
          `insert into cuenta_consumo (id, empresa_id, sucursal_id, servicio_id, abierta_por, abierta_en) values ($1, $2, $3, $4, $5, $6)`,
          [randomUUID(), m.empresa, m.sucursal, id, m.persona, AHORA],
        ),
      );
    });
  });

  it("aislamiento: otra empresa no ve los servicios ni puede escribir ni cerrar los de esta", async () => {
    const id = randomUUID();
    await conAppDe(b(), m, async (s) => {
      acepta(await abrir(s, { id, sucursal: sucursalB }));
      expect((await s.confirmar()).ok).toBe(true);
    });
    await conAppDe(b(), otra, async (s) => {
      const ve = await s.intentar(
        "select count(*)::int as n from servicio_de_sucursal where id = $1",
        [id],
      );
      expect(ve.ok && ve.rows[0]?.["n"]).toBe(0);
      const escribe = await abrir(s, {
        empresa: m.empresa,
        sucursal: sucursalB,
        por: otra.persona,
      });
      expect(escribe.ok).toBe(false);
      const cierra = await cerrar(s, id, otra.persona);
      expect(cierra.ok && cierra.filas).toBe(0);
    });
    await conAppDe(b(), m, async (s) => {
      const sigue = await s.intentar("select estado from servicio_de_sucursal where id = $1", [id]);
      expect(sigue.ok && sigue.rows[0]?.["estado"]).toBe("ABIERTO");
    });
  });

  describe("reversión", () => {
    const REVERSION = "reversiones/0119_revertir_servicio_de_sucursal.sql";
    const MIGRACION = "0119_servicio_de_sucursal.sql";
    const foto = async (c: pg.Client): Promise<string> => {
      const tablas = await c.query(
        `select table_name from information_schema.tables where table_schema = 'public' and table_name = 'servicio_de_sucursal'`,
      );
      // Los de 0422 son del servicio de TURNO (otra cosa): no entran en esta foto.
      const columnas = await c.query(
        `select table_name, column_name from information_schema.columns where table_schema = 'public' and column_name = 'servicio_id' and table_name not in ('turno', 'profesional_de_servicio') order by 1`,
      );
      const funciones = await c.query(
        `select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname like 'servicio\\_%' and p.proname <> 'servicio_de_turno_validar' order by 1`,
      );
      return JSON.stringify([tablas.rows, columnas.rows, funciones.rows]);
    };

    it("sin datos revierte (sin tabla, columnas ni funciones) y la migración se puede volver a aplicar con el mismo resultado", async () => {
      const aparte = await crearBaseAparte(base as NonNullable<typeof base>);
      const c = new pg.Client({ connectionString: aparte.base.dueno });
      await c.connect();
      try {
        const con = await foto(c);
        const reversion = await readFile(join(CARPETA_DE_MIGRACIONES, REVERSION), "utf8");
        const migracion = await readFile(join(CARPETA_DE_MIGRACIONES, MIGRACION), "utf8");
        await c.query(reversion);
        const sin = await foto(c);
        expect(sin).not.toBe(con);
        expect(sin).toBe("[[],[],[]]");
        expect(
          (await c.query("select 1 from public.migracion where nombre = $1", [MIGRACION])).rowCount,
        ).toBe(0);
        await c.query(reversion).then(
          () => expect.unreachable("revertir sin la tabla tiene que avisar"),
          (error: unknown) => expect((error as { code?: string }).code).toBe("55000"),
        );
        await c.query(migracion);
        expect(await foto(c)).toBe(con);
      } finally {
        await c.end();
        await aparte.destruir();
      }
    });

    it("con un servicio FRENA (55000) y no cambia nada", async () => {
      const aparte = await crearBaseAparte(base as NonNullable<typeof base>);
      const c = new pg.Client({ connectionString: aparte.base.dueno });
      await c.connect();
      try {
        const mundo = await crearMundo(c);
        await conAppDe(aparte.base, mundo, async (s) => {
          acepta(
            await s.intentar(
              `insert into servicio_de_sucursal (id, empresa_id, sucursal_id, fecha_negocio, numero, abierto_en, abierto_por)
               values ($1, $2, $3, $4, 1, $5, $6)`,
              [randomUUID(), mundo.empresa, mundo.sucursal, FECHA, AHORA, mundo.persona],
            ),
          );
          expect((await s.confirmar()).ok).toBe(true);
        });
        const antes = await foto(c);
        const reversion = await readFile(join(CARPETA_DE_MIGRACIONES, REVERSION), "utf8");
        const fallo = await c.query(reversion).then(
          () => null,
          (error: unknown) => error as { code?: string; message?: string },
        );
        expect(fallo?.code).toBe("55000");
        expect(fallo?.message).toContain("no se revierte sin decisión del dueño");
        expect(await foto(c)).toBe(antes);
        expect(
          (await c.query("select 1 from public.migracion where nombre = $1", [MIGRACION])).rowCount,
        ).toBe(1);
      } finally {
        await c.end();
        await aparte.destruir();
      }
    });
  });
});
