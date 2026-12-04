import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { crearBaseAparte } from "./entorno";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";
import { acepta, conAppDe, crearMundo, type Mundo } from "./fiscal-apoyo";
import {
  HUELLA,
  abrirSesion,
  claveNueva,
  crearCaja,
  crearEscenario,
  movimiento,
  textoDe,
  type Escenario,
} from "./caja-apoyo";
import { rubroDeBase } from "./compras-gastos-apoyo";
import { nombreUnico, sufijoUnico } from "./unicos";
import type { SesionDePrueba, Intento } from "./sesiones";

/**
 * Migración 0134 (GS-CAJA): la salida de dinero con rubro de gasto y sucursal imputada. SQL directo con el rol de la aplicación sobre una base propia con todas las migraciones. Cada caso corre en una
 * transacción que se deshace (`conAppDe`), salvo la compatibilidad con lo viejo, la reversión y la concurrencia, que confirman datos de verdad. Previene: una salida de gasto nueva sin rubro, con un rubro
 * desactivado, de otra empresa o en una entrada; una imputación a una sucursal de otra empresa; que la restricción «rubro obligatorio» (NOT VALID) toque o rechace lo ya guardado; que la reversión borre
 * salidas imputadas sin avisar; y que usar un rubro y desactivarlo a la vez deje una salida con un rubro desactivado.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const AHORA = "2026-11-09T22:00:00Z";
const MIGRACION = "0134_salida_de_dinero_con_rubro_y_sucursal.sql";
const REVERSION = "reversiones/0134_revertir_salida_de_dinero_con_rubro_y_sucursal.sql";

type Imputada = Partial<{
  categoria: string;
  rubroId: string | null;
  sucursalImputadaId: string | null;
  sentido: "ENTRADA" | "SALIDA";
  importe: string;
  movimientoId: string | null;
  clave: string;
}>;

describe.skipIf(base === null)(
  "migración 0134: salida de dinero con rubro y sucursal (SQL directo)",
  () => {
    let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
    let dueno: pg.Client;
    let m: Mundo;
    let esc: Escenario;
    let otra: Mundo;
    let sucursalDos: string;
    let rubro: string;
    let rubroDeOtra: string;

    beforeAll(async () => {
      if (base === null) return;
      propia = await crearBaseAparte(base);
      dueno = new pg.Client({ connectionString: propia.base.dueno });
      await dueno.connect();
      m = await crearMundo(dueno);
      esc = await crearEscenario(dueno, m);
      otra = await crearMundo(dueno);
      sucursalDos = (
        await dueno.query<{ id: string }>(
          "insert into sucursal (empresa_id, nombre) values ($1, 'Norte') returning id",
          [m.empresa],
        )
      ).rows[0]?.id as string;
      rubro = await rubroDeBase(dueno, m);
      rubroDeOtra = await rubroDeBase(dueno, otra);
    });
    afterAll(async () => {
      await dueno.end();
      await propia.destruir();
    });

    const b = () => propia.base;

    // ---------------------------------------------------------------------------------------------
    // Apoyo
    // ---------------------------------------------------------------------------------------------
    const insertarActo = (
      s: SesionDePrueba,
      sesion: string,
      a: Imputada,
      mundo: Mundo = m,
    ): Promise<Intento> =>
      s.intentar(
        `insert into movimiento_de_dinero (empresa_id, sucursal_id, sesion_id, sentido, importe, categoria, motivo, movimiento_id, clave, huella,
                                         registrado_por, registrado_en, rubro_id, sucursal_imputada_id)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14) returning id`,
        [
          mundo.empresa,
          mundo.sucursal,
          sesion,
          a.sentido ?? "SALIDA",
          a.importe ?? "100.00",
          (a.sentido ?? "SALIDA") === "SALIDA" ? (a.categoria ?? "GASTO_MENOR") : null,
          (a.sentido ?? "SALIDA") === "SALIDA" ? "Flete" : null,
          a.movimientoId ?? null,
          a.clave ?? claveNueva(),
          HUELLA,
          mundo.persona,
          AHORA,
          a.rubroId ?? null,
          a.sucursalImputadaId ?? null,
        ],
      );

    /** Una sesión de caja abierta y confirmada en una caja nueva. */
    const sesionNueva = async (): Promise<string> => {
      const caja = await crearCaja(dueno, m, nombreUnico("Caja"));
      let sesion = "";
      await conAppDe(b(), m, async (s) => {
        sesion = (await abrirSesion(s, esc, { caja })).sesion;
        expect((await s.confirmar()).ok).toBe(true);
      });
      return sesion;
    };

    /** El egreso manual en efectivo de una salida y su acto, con lo que diga `a`. */
    const salida = async (
      s: SesionDePrueba,
      sesion: string,
      a: Imputada = {},
    ): Promise<Intento> => {
      const importe = a.importe ?? "100.00";
      const egreso = textoDe(
        await movimiento(s, esc, sesion, {
          clase: "EGRESO_MANUAL",
          medio: "EFECTIVO",
          importe: `-${importe}`,
          motivo: "Flete",
        }),
        "id",
      );
      return insertarActo(s, sesion, { ...a, importe, movimientoId: egreso });
    };

    const rechazo = (r: Intento, restriccion: string): void => {
      expect(r.ok, JSON.stringify(r)).toBe(false);
      if (!r.ok) expect(r.restriccion, `${r.codigo}: ${r.mensaje}`).toBe(restriccion);
    };

    const filas = async <T extends Record<string, unknown>>(
      texto: string,
      parametros: unknown[] = [],
    ) => (await dueno.query<T>(texto, parametros)).rows;

    // ---------------------------------------------------------------------------------------------
    describe("estructura y privilegios", () => {
      it("dos columnas NULLABLES nuevas; «rubro obligatorio» es NOT VALID (no revisa lo viejo) y las demás restricciones están validadas", async () => {
        const columnas = await filas<{
          column_name: string;
          is_nullable: string;
          data_type: string;
        }>(
          `select column_name, is_nullable, data_type from information_schema.columns
          where table_name = 'movimiento_de_dinero' and column_name in ('rubro_id', 'sucursal_imputada_id') order by column_name`,
        );
        expect(columnas).toEqual([
          { column_name: "rubro_id", is_nullable: "YES", data_type: "uuid" },
          { column_name: "sucursal_imputada_id", is_nullable: "YES", data_type: "uuid" },
        ]);
        const restricciones = await filas<{ conname: string; convalidated: boolean }>(
          `select conname, convalidated from pg_constraint
          where conrelid = 'movimiento_de_dinero'::regclass
            and conname in ('movimiento_de_dinero_rubro_fkey', 'movimiento_de_dinero_sucursal_imputada_fkey', 'movimiento_de_dinero_imputacion_ck',
                            'movimiento_de_dinero_rubro_admitido_ck', 'movimiento_de_dinero_rubro_obligatorio_ck')
          order by conname`,
        );
        expect(restricciones).toEqual([
          { conname: "movimiento_de_dinero_imputacion_ck", convalidated: true },
          { conname: "movimiento_de_dinero_rubro_admitido_ck", convalidated: true },
          { conname: "movimiento_de_dinero_rubro_fkey", convalidated: true },
          { conname: "movimiento_de_dinero_rubro_obligatorio_ck", convalidated: false },
          { conname: "movimiento_de_dinero_sucursal_imputada_fkey", convalidated: true },
        ]);
      });

      it("la aplicación inserta las dos columnas nuevas y nada más: sigue sin UPDATE ni DELETE; la función del disparador fija su search_path, no es SECURITY DEFINER ni la ejecuta PUBLIC", async () => {
        for (const columna of ["rubro_id", "sucursal_imputada_id"]) {
          const { rows } = await dueno.query<{ i: boolean; u: boolean }>(
            `select has_column_privilege('pedernal_app', 'public.movimiento_de_dinero', $1, 'INSERT') as i,
                  has_column_privilege('pedernal_app', 'public.movimiento_de_dinero', $1, 'UPDATE') as u`,
            [columna],
          );
          expect(rows[0], columna).toEqual({ i: true, u: false });
        }
        const { rows } = await dueno.query<{ fijo: boolean; definer: boolean; publica: boolean }>(
          `select coalesce(p.proconfig::text like '%search_path%', false) as fijo, p.prosecdef as definer,
                has_function_privilege('public', p.oid, 'EXECUTE') as publica
           from pg_proc p where p.proname = 'movimiento_de_dinero_rubro_activo'`,
        );
        expect(rows).toEqual([{ fijo: true, definer: false, publica: false }]);
      });
    });

    // ---------------------------------------------------------------------------------------------
    describe("lo que acepta y lo que rechaza la base", () => {
      it("un GASTO_MENOR u OTRO NUEVO sin rubro falla; con rubro entra (con o sin sucursal imputada); las otras cuatro categorías entran sin rubro", async () => {
        const sesion = await sesionNueva();
        for (const categoria of ["GASTO_MENOR", "OTRO"]) {
          await conAppDe(b(), m, async (s) => {
            rechazo(
              await salida(s, sesion, { categoria }),
              "movimiento_de_dinero_rubro_obligatorio_ck",
            );
          });
          await conAppDe(b(), m, async (s) => {
            acepta(await salida(s, sesion, { categoria, rubroId: rubro }));
            acepta(
              await salida(s, sesion, {
                categoria,
                rubroId: rubro,
                sucursalImputadaId: sucursalDos,
              }),
            );
          });
        }
        await conAppDe(b(), m, async (s) => {
          for (const categoria of ["RETIRO_DEL_DUENO", "ADELANTO_DE_SUELDO", "PROPINA_ENTREGADA"]) {
            acepta(await salida(s, sesion, { categoria }));
          }
        });
      });

      it("el rubro no se admite en las otras categorías, y la sucursal imputada no viaja sin rubro", async () => {
        const sesion = await sesionNueva();
        for (const categoria of ["RETIRO_DEL_DUENO", "ADELANTO_DE_SUELDO", "PROPINA_ENTREGADA"]) {
          await conAppDe(b(), m, async (s) => {
            rechazo(
              await salida(s, sesion, { categoria, rubroId: rubro }),
              "movimiento_de_dinero_rubro_admitido_ck",
            );
          });
        }
        await conAppDe(b(), m, async (s) => {
          rechazo(
            await salida(s, sesion, {
              categoria: "RETIRO_DEL_DUENO",
              sucursalImputadaId: sucursalDos,
            }),
            "movimiento_de_dinero_imputacion_ck",
          );
        });
      });

      it("el rubro y la sucursal imputada solo son de una SALIDA: en una ENTRADA fallan", async () => {
        const sesion = await sesionNueva();
        await conAppDe(b(), m, async (s) => {
          rechazo(
            await insertarActo(s, sesion, { sentido: "ENTRADA", rubroId: rubro }),
            "movimiento_de_dinero_imputacion_ck",
          );
        });
        await conAppDe(b(), m, async (s) => {
          rechazo(
            await insertarActo(s, sesion, { sentido: "ENTRADA", sucursalImputadaId: sucursalDos }),
            "movimiento_de_dinero_imputacion_ck",
          );
        });
      });

      it("un rubro DESACTIVADO no entra en una salida nueva; uno activo sí", async () => {
        const sesion = await sesionNueva();
        const inactivo = await rubroDeBase(dueno, m, nombreUnico("Inactivo"), false);
        await conAppDe(b(), m, async (s) => {
          rechazo(
            await salida(s, sesion, { rubroId: inactivo }),
            "movimiento_de_dinero_rubro_inactivo",
          );
        });
        await conAppDe(b(), m, async (s) => {
          acepta(await salida(s, sesion, { rubroId: rubro }));
        });
      });

      it("AISLAMIENTO: un rubro o una sucursal de otra empresa no se pueden imputar", async () => {
        const sesion = await sesionNueva();
        const sucursalDeOtra = otra.sucursal;
        await conAppDe(b(), m, async (s) => {
          rechazo(
            await salida(s, sesion, { rubroId: rubroDeOtra }),
            "movimiento_de_dinero_rubro_fkey",
          );
        });
        await conAppDe(b(), m, async (s) => {
          rechazo(
            await salida(s, sesion, { rubroId: rubro, sucursalImputadaId: sucursalDeOtra }),
            "movimiento_de_dinero_sucursal_imputada_fkey",
          );
        });
      });

      it("sigue siendo de solo inserción: ni el dueño de la base actualiza o borra una salida con rubro", async () => {
        const sesion = await sesionNueva();
        let acto = "";
        await conAppDe(b(), m, async (s) => {
          const r = await salida(s, sesion, { rubroId: rubro, sucursalImputadaId: sucursalDos });
          acto = textoDe(r, "id");
          expect((await s.confirmar()).ok).toBe(true);
        });
        for (const sentencia of [
          "update movimiento_de_dinero set rubro_id = null where id = $1",
          "update movimiento_de_dinero set sucursal_imputada_id = null where id = $1",
          "delete from movimiento_de_dinero where id = $1",
        ]) {
          await expect(dueno.query(sentencia, [acto])).rejects.toThrow();
        }
        expect(
          await filas(
            "select rubro_id, sucursal_imputada_id from movimiento_de_dinero where id = $1",
            [acto],
          ),
        ).toEqual([{ rubro_id: rubro, sucursal_imputada_id: sucursalDos }]);
      });
    });

    // ---------------------------------------------------------------------------------------------
    describe("concurrencia: usar un rubro y desactivarlo a la vez", () => {
      const conAislamiento = ["read committed", "serializable"] as const;

      for (const aislamiento of conAislamiento) {
        it(`(${aislamiento}) con el rubro en proceso de desactivarse (sin confirmar), la salida ESPERA y, al confirmarse, NO entra con el rubro desactivado`, async () => {
          const sesion = await sesionNueva();
          const nuevo = await rubroDeBase(dueno, m, nombreUnico("Vol"));
          // La desactivación queda abierta con su bloqueo; la salida llega mientras tanto.
          const desactivador = new pg.Client({ connectionString: propia.base.dueno });
          await desactivador.connect();
          try {
            await desactivador.query("begin");
            await desactivador.query("update rubro_de_gasto set activo = false where id = $1", [
              nuevo,
            ]);
            const resultado = conAppDe(
              b(),
              m,
              async (s) => {
                const r = await salida(s, sesion, { rubroId: nuevo });
                if (r.ok) await s.confirmar();
                return r;
              },
              m.persona,
              aislamiento,
            );
            await new Promise((resolver) => setTimeout(resolver, 400));
            await desactivador.query("commit");
            const r = await resultado;
            // Nunca una salida con un rubro desactivado: o se rechaza por rubro inactivo, o (serializable) la base manda reintentar y el reintento lo ve inactivo.
            expect(r.ok).toBe(false);
            if (!r.ok) {
              expect([r.restriccion, r.codigo]).toContainEqual(
                expect.stringMatching(/movimiento_de_dinero_rubro_inactivo|40001/),
              );
            }
          } finally {
            await desactivador.end();
          }
          expect(
            await filas("select 1 from movimiento_de_dinero where rubro_id = $1", [nuevo]),
          ).toEqual([]);
        });
      }

      it("con la salida YA confirmada, desactivar el rubro después no la toca (queda con su rubro) y la desactivación entra", async () => {
        const sesion = await sesionNueva();
        const nuevo = await rubroDeBase(dueno, m, nombreUnico("Despues"));
        await conAppDe(b(), m, async (s) => {
          acepta(await salida(s, sesion, { rubroId: nuevo }));
          expect((await s.confirmar()).ok).toBe(true);
        });
        await dueno.query("update rubro_de_gasto set activo = false where id = $1", [nuevo]);
        expect(
          await filas<{ n: string }>(
            "select count(*)::text as n from movimiento_de_dinero where rubro_id = $1",
            [nuevo],
          ),
        ).toEqual([{ n: "1" }]);
      });
    });
  },
);

// -------------------------------------------------------------------------------------------------
// Compatibilidad con lo viejo y reversión: sobre una base propia, con filas de ANTES de la migración
// -------------------------------------------------------------------------------------------------
describe.skipIf(base === null)("0134: compatibilidad con las salidas viejas y reversión", () => {
  it("aplicada sobre una base con salidas viejas (sin rubro, gasto menor y otro incluidos) no falla ni las toca; lo nuevo sí exige rubro; la reversión frena con filas con rubro", async () => {
    if (base === null) return;
    const aparte = await crearBaseAparte(base);
    const c = new pg.Client({ connectionString: aparte.base.dueno });
    await c.connect();
    try {
      const reversion = await readFile(join(CARPETA_DE_MIGRACIONES, REVERSION), "utf8");
      const migracion = await readFile(join(CARPETA_DE_MIGRACIONES, MIGRACION), "utf8");
      const correr = async (texto: string): Promise<string | null> => {
        try {
          await c.query(`begin; ${texto}; commit;`);
          return null;
        } catch (e) {
          await c.query("rollback");
          return (e as { message: string }).message;
        }
      };
      const columnas = async () =>
        Number(
          (
            await c.query<{ n: string }>(
              "select count(*) as n from information_schema.columns where table_name = 'movimiento_de_dinero' and column_name in ('rubro_id', 'sucursal_imputada_id')",
            )
          ).rows[0]?.n,
        );

      // Volver a «antes de 0134» (sin filas, la reversión no pierde nada y se puede repetir).
      expect(await columnas()).toBe(2);
      expect(await correr(reversion)).toBeNull();
      expect(await correr(reversion)).toBeNull();
      expect(await columnas()).toBe(0);
      expect(
        (await c.query("select 1 from migracion where nombre = $1", [MIGRACION])).rowCount,
      ).toBe(0);

      // Salidas «de antes»: sin rubro, con las categorías que hoy lo exigen y con las que no.
      const mundo = await crearMundo(c);
      const escenario = await crearEscenario(c, mundo);
      const caja = await crearCaja(c, mundo, "Caja de lo viejo");
      let sesion = "";
      await conAppDe(aparte.base, mundo, async (s) => {
        sesion = (await abrirSesion(s, escenario, { caja })).sesion;
        expect((await s.confirmar()).ok).toBe(true);
      });
      const categoriasViejas = [
        "GASTO_MENOR",
        "OTRO",
        "RETIRO_DEL_DUENO",
        "PROPINA_ENTREGADA",
        "ADELANTO_DE_SUELDO",
      ];
      await conAppDe(aparte.base, mundo, async (s) => {
        for (const categoria of categoriasViejas) {
          const egreso = textoDe(
            await movimiento(s, escenario, sesion, {
              clase: "EGRESO_MANUAL",
              medio: "EFECTIVO",
              importe: "-7.00",
              motivo: "Viejo",
            }),
            "id",
          );
          acepta(
            await s.intentar(
              `insert into movimiento_de_dinero (empresa_id, sucursal_id, sesion_id, sentido, importe, categoria, motivo, movimiento_id, clave, huella, registrado_por, registrado_en)
               values ($1, $2, $3, 'SALIDA', 7, $4, 'Viejo', $5, $6, $7, $8, $9)`,
              [
                mundo.empresa,
                mundo.sucursal,
                sesion,
                categoria,
                egreso,
                claveNueva(),
                HUELLA,
                mundo.persona,
                AHORA,
              ],
            ),
          );
        }
        expect((await s.confirmar()).ok).toBe(true);
      });
      const fotoDeLoViejo = async () =>
        JSON.stringify(
          (
            await c.query(
              `select id, sucursal_id, sesion_id, sentido, importe::text, categoria, motivo, movimiento_id, clave, huella, registrado_por, registrado_en
                 from movimiento_de_dinero order by id`,
            )
          ).rows,
        );
      const antes = await fotoDeLoViejo();
      expect(JSON.parse(antes)).toHaveLength(5);

      // Aplicar la migración sobre esas filas: no falla y no las toca (quedan «sin rubro»).
      expect(await correr(migracion)).toBeNull();
      expect(await columnas()).toBe(2);
      expect(await fotoDeLoViejo()).toBe(antes);
      expect(
        (
          await c.query<{ n: string }>(
            "select count(*) as n from movimiento_de_dinero where rubro_id is null and sucursal_imputada_id is null",
          )
        ).rows[0]?.n,
      ).toBe("5");
      // La restricción de lo nuevo quedó sin validar (las viejas la incumplen a propósito).
      expect(
        (
          await c.query<{ convalidated: boolean }>(
            "select convalidated from pg_constraint where conname = 'movimiento_de_dinero_rubro_obligatorio_ck'",
          )
        ).rows[0]?.convalidated,
      ).toBe(false);

      // Una salida NUEVA de gasto sin rubro ya no entra; con rubro, sí.
      const rubro = await rubroDeBase(c, mundo);
      await conAppDe(aparte.base, mundo, async (s) => {
        const egreso = textoDe(
          await movimiento(s, escenario, sesion, {
            clase: "EGRESO_MANUAL",
            medio: "EFECTIVO",
            importe: "-3.00",
            motivo: "Nuevo",
          }),
          "id",
        );
        const insertar = (rubroId: string | null) =>
          s.intentar(
            `insert into movimiento_de_dinero (empresa_id, sucursal_id, sesion_id, sentido, importe, categoria, motivo, movimiento_id, clave, huella, registrado_por, registrado_en, rubro_id)
             values ($1, $2, $3, 'SALIDA', 3, 'GASTO_MENOR', 'Nuevo', $4, $5, $6, $7, $8, $9)`,
            [
              mundo.empresa,
              mundo.sucursal,
              sesion,
              egreso,
              claveNueva(),
              HUELLA,
              mundo.persona,
              AHORA,
              rubroId,
            ],
          );
        const sinRubro = await insertar(null);
        expect(sinRubro.ok).toBe(false);
        if (!sinRubro.ok)
          expect(sinRubro.restriccion).toBe("movimiento_de_dinero_rubro_obligatorio_ck");
      });
      await conAppDe(aparte.base, mundo, async (s) => {
        const egreso = textoDe(
          await movimiento(s, escenario, sesion, {
            clase: "EGRESO_MANUAL",
            medio: "EFECTIVO",
            importe: "-3.00",
            motivo: "Nuevo",
          }),
          "id",
        );
        acepta(
          await s.intentar(
            `insert into movimiento_de_dinero (empresa_id, sucursal_id, sesion_id, sentido, importe, categoria, motivo, movimiento_id, clave, huella, registrado_por, registrado_en, rubro_id)
             values ($1, $2, $3, 'SALIDA', 3, 'GASTO_MENOR', 'Nuevo', $4, $5, $6, $7, $8, $9)`,
            [
              mundo.empresa,
              mundo.sucursal,
              sesion,
              egreso,
              claveNueva(),
              HUELLA,
              mundo.persona,
              AHORA,
              rubro,
            ],
          ),
        );
        expect((await s.confirmar()).ok).toBe(true);
      });

      // La reversión FRENA con una salida imputada, sin dejar nada a medias; con lo viejo solamente no habría perdido nada.
      expect(await correr(reversion)).toMatch(/1 salidas de dinero con rubro o sucursal imputada/);
      expect(await columnas()).toBe(2);
      expect(
        (await c.query("select 1 from pg_trigger where tgname = 'movimiento_de_dinero_rubro'"))
          .rowCount,
      ).toBe(1);
      expect(
        (
          await c.query<{ n: string }>(
            "select count(*) as n from movimiento_de_dinero where rubro_id is not null",
          )
        ).rows[0]?.n,
      ).toBe("1");
    } finally {
      await c.end();
      await aparte.destruir();
    }
  });

  it("la reversión sin salidas imputadas deja el esquema como antes (sin columnas, restricciones ni disparador), se repite sin cambios y se puede volver a migrar", async () => {
    if (base === null) return;
    const aparte = await crearBaseAparte(base);
    const c = new pg.Client({ connectionString: aparte.base.dueno });
    await c.connect();
    try {
      const reversion = await readFile(join(CARPETA_DE_MIGRACIONES, REVERSION), "utf8");
      const migracion = await readFile(join(CARPETA_DE_MIGRACIONES, MIGRACION), "utf8");
      const resto = async () =>
        (
          await c.query<{ n: string }>(
            `select (
               (select count(*) from information_schema.columns where table_name = 'movimiento_de_dinero' and column_name in ('rubro_id', 'sucursal_imputada_id'))
             + (select count(*) from pg_constraint where conrelid = 'movimiento_de_dinero'::regclass and conname like 'movimiento_de_dinero_rubro%')
             + (select count(*) from pg_constraint where conname in ('movimiento_de_dinero_imputacion_ck', 'movimiento_de_dinero_sucursal_imputada_fkey'))
             + (select count(*) from pg_trigger where tgname = 'movimiento_de_dinero_rubro')
             + (select count(*) from pg_proc where proname = 'movimiento_de_dinero_rubro_activo')
             )::text as n`,
          )
        ).rows[0]?.n;
      expect(await resto()).not.toBe("0");
      for (let vez = 0; vez < 2; vez++) {
        await c.query(`begin; ${reversion}; commit;`);
        expect(await resto()).toBe("0");
      }
      await c.query(migracion);
      expect(await resto()).not.toBe("0");
      // Sin el rol dueño (sin BYPASSRLS) la reversión no corre.
      const rol = `revisor_${sufijoUnico()}`;
      await c.query(`create role ${rol} nologin`);
      try {
        await expect(
          c.query(`begin; set local role ${rol}; ${reversion}; commit;`),
        ).rejects.toThrow(/rol dueño/);
        await c.query("rollback");
      } finally {
        await c.query(`drop role ${rol}`);
      }
    } finally {
      await c.end();
      await aparte.destruir();
    }
  });
});
