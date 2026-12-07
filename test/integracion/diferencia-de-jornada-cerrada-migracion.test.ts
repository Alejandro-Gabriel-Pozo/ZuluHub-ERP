import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { crearBaseAparte } from "./entorno";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";
import { acepta, check, clave, conAppDe, crearMundo, denegado, type Mundo } from "./fiscal-apoyo";
import {
  AHORA,
  DESPUES,
  HUELLA,
  abrirSesion,
  asegurarJornada,
  claveNueva,
  crearCaja,
  crearEscenario,
  movimiento,
  textoDe,
  type Escenario,
} from "./caja-apoyo";
import type { SesionDePrueba } from "./sesiones";

/**
 * Migración 0152 (PR-CAJ-8a, DEC-CAJ-115 y 116): la «diferencia de jornada cerrada». SQL directo con el rol de la aplicación sobre una base propia con todas las migraciones; cada caso corre en una
 * transacción que se deshace (`conAppDe`), salvo la concurrencia y la compatibilidad con lo viejo, que confirman datos de verdad. Previene: una corrección de una jornada que no está cerrada, de otra
 * sucursal o de una sesión de otra jornada; una fecha de entrada que no es la de la jornada en la que entra (hoy, o la siguiente si hoy ya está cerrada); una corrección que queda DENTRO de una jornada que
 * se cierra a la vez; una modificación o un borrado; el cruce entre empresas; y que la restricción de la vía vieja (`corrige_jornada`) toque o rechace lo ya guardado.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const MIGRACION = "0152_diferencia_de_jornada_cerrada.sql";
const REVERSION = "reversiones/0152_revertir_diferencia_de_jornada_cerrada.sql";
/** La jornada de hoy de `AHORA` (19:00 en Buenos Aires, con corte 04:00). */
const HOY = "2026-11-09";
const MANANA = "2026-11-10";
const CORREGIDA = "2026-10-01";

type Campos = Partial<{
  sucursalId: string;
  jornada: string;
  sesion: string;
  medio: string;
  cuenta: string | null;
  importe: string;
  moneda: string;
  motivo: string;
  fechaDeRegistro: string;
  registradoEn: string;
  clave: string;
  huella: string;
  persona: string;
}>;

describe.skipIf(base === null)(
  "migración 0152: diferencia de jornada cerrada (SQL directo)",
  () => {
    let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
    let dueno: pg.Client;
    let m: Mundo;
    let esc: Escenario;
    let otra: Mundo;
    let sesionCorregida: string;
    let sesionDeOtraJornada: string;
    let sucursalDos: string;

    beforeAll(async () => {
      if (base === null) return;
      propia = await crearBaseAparte(base);
      dueno = new pg.Client({ connectionString: propia.base.dueno });
      await dueno.connect();
      m = await crearMundo(dueno);
      otra = await crearMundo(dueno);
      await dueno.query("update sucursal set hora_de_corte = '04:00' where empresa_id = any($1)", [
        [m.empresa, otra.empresa],
      ]);
      esc = await crearEscenario(dueno, m);
      sucursalDos = (
        await dueno.query<{ id: string }>(
          "insert into sucursal (empresa_id, nombre) values ($1, 'Norte') returning id",
          [m.empresa],
        )
      ).rows[0]?.id as string;

      // La jornada CORREGIDA (cerrada, con su sesión) y otra, EN_AUDITORIA, con la suya.
      const cajaVieja = await crearCaja(dueno, m, "Caja vieja");
      await conAppDe(b(), m, async (s) => {
        sesionCorregida = (
          await abrirSesion(s, esc, { caja: cajaVieja, abiertaEn: "2026-10-01T15:00:00Z" })
        ).sesion;
        sesionDeOtraJornada = (
          await abrirSesion(s, esc, { caja: esc.caja, abiertaEn: "2026-10-02T15:00:00Z" })
        ).sesion;
        for (const fecha of [CORREGIDA, "2026-10-02"]) {
          acepta(
            await s.intentar(
              `update jornada_de_sucursal set estado = 'EN_AUDITORIA', auditoria_iniciada_en = $3, auditoria_iniciada_por = $4
              where empresa_id = $1 and fecha_negocio = $2`,
              [m.empresa, fecha, AHORA, m.persona],
            ),
          );
        }
        acepta(
          await s.intentar(
            `update jornada_de_sucursal set estado = 'CERRADA', cerrada_en = $2, cerrada_por = $3, huella_de_cierre = $4
            where empresa_id = $1 and fecha_negocio = $5`,
            [m.empresa, DESPUES, m.persona, HUELLA, CORREGIDA],
          ),
        );
        const r = await s.confirmar();
        expect(r.ok, r.ok ? "" : `${r.restriccion}: ${r.mensaje}`).toBe(true);
      });
    });
    afterAll(async () => {
      await dueno.end();
      await propia.destruir();
    });

    const b = () => propia.base;

    const insertar = (s: SesionDePrueba, c: Campos = {}, mundo: Mundo = m) =>
      s.intentar(
        `insert into diferencia_de_jornada_cerrada (empresa_id, sucursal_id, jornada_corregida, sesion_corregida_id, medio_de_pago_id, cuenta_de_cobro_id,
                                                  importe, moneda, motivo, fecha_de_registro, registrado_por, registrado_en, clave, huella)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14) returning id`,
        [
          mundo.empresa,
          c.sucursalId ?? mundo.sucursal,
          c.jornada ?? CORREGIDA,
          c.sesion ?? sesionCorregida,
          c.medio ?? esc.medios.EFECTIVO,
          c.cuenta ?? null,
          c.importe ?? "-500.00",
          c.moneda ?? "ARS",
          c.motivo ?? "Diferencia de arqueo",
          c.fechaDeRegistro ?? HOY,
          c.persona ?? mundo.persona,
          c.registradoEn ?? AHORA,
          c.clave ?? claveNueva(),
          c.huella ?? HUELLA,
        ],
      );

    /** Cierra la jornada de hoy dentro de la transacción de la prueba (la sesión de hoy queda sin cerrar: no importa para esta tabla). */
    const cerrarHoy = async (s: SesionDePrueba, fecha = HOY): Promise<void> => {
      await asegurarJornada(s, m, fecha);
      acepta(
        await s.intentar(
          `update jornada_de_sucursal set estado = 'EN_AUDITORIA', auditoria_iniciada_en = $3, auditoria_iniciada_por = $4
          where empresa_id = $1 and sucursal_id = $5 and fecha_negocio = $2`,
          [m.empresa, fecha, AHORA, m.persona, m.sucursal],
        ),
      );
      acepta(
        await s.intentar(
          `update jornada_de_sucursal set estado = 'CERRADA', cerrada_en = $2, cerrada_por = $3, huella_de_cierre = $4
          where empresa_id = $1 and sucursal_id = $6 and fecha_negocio = $5`,
          [m.empresa, DESPUES, m.persona, HUELLA, fecha, m.sucursal],
        ),
      );
    };

    const cuenta = async <T extends Record<string, unknown>>(sql: string, p: unknown[] = []) =>
      (await dueno.query<T>(sql, p)).rows;

    // -------------------------------------------------------------------------------------------
    describe("estructura y privilegios", () => {
      it("RLS y FORCE; la aplicación inserta y lee, y no actualiza ni borra ninguna columna; la función no es SECURITY DEFINER y fija su search_path", async () => {
        const [t] = await cuenta<{ rls: boolean; forzada: boolean }>(
          `select relrowsecurity as rls, relforcerowsecurity as forzada from pg_class where oid = 'diferencia_de_jornada_cerrada'::regclass`,
        );
        expect(t).toEqual({ rls: true, forzada: true });
        const [p] = await cuenta<{
          i: boolean;
          s: boolean;
          u: boolean;
          d: boolean;
          publico: boolean;
        }>(
          `select has_any_column_privilege('pedernal_app', 'diferencia_de_jornada_cerrada', 'INSERT') as i,
                has_table_privilege('pedernal_app', 'diferencia_de_jornada_cerrada', 'SELECT') as s,
                has_table_privilege('pedernal_app', 'diferencia_de_jornada_cerrada', 'UPDATE') as u,
                has_table_privilege('pedernal_app', 'diferencia_de_jornada_cerrada', 'DELETE') as d,
                has_table_privilege('public', 'diferencia_de_jornada_cerrada', 'SELECT') as publico`,
        );
        expect(p).toEqual({ i: true, s: true, u: false, d: false, publico: false });
        const [f] = await cuenta<{ fijo: boolean; definer: boolean }>(
          `select coalesce(proconfig::text like '%search_path%', false) as fijo, prosecdef as definer
           from pg_proc where proname = 'diferencia_de_jornada_cerrada_validar_alta'`,
        );
        expect(f).toEqual({ fijo: true, definer: false });
      });

      it("la restricción de la vía vieja quedó SIN validar (no revisa lo guardado) y la nueva tabla tiene todas sus restricciones validadas", async () => {
        const filasDeRestricciones = await cuenta<{ conname: string; convalidated: boolean }>(
          `select conname, convalidated from pg_constraint
          where conname = 'movimiento_caja_sin_corrige_jornada_ck' or conrelid = 'diferencia_de_jornada_cerrada'::regclass
          order by conname`,
        );
        for (const r of filasDeRestricciones) {
          expect(r.convalidated, r.conname).toBe(
            r.conname !== "movimiento_caja_sin_corrige_jornada_ck",
          );
        }
        expect(filasDeRestricciones.map((r) => r.conname)).toContain(
          "movimiento_caja_sin_corrige_jornada_ck",
        );
      });

      it("el motivo y la clave tienen la forma de `movimiento_caja` (paridad con 0027: mismo largo y misma lista de permitidos)", async () => {
        const definicion = async (tabla: string, sufijo: string): Promise<string> =>
          (
            await cuenta<{ d: string }>(
              `select pg_get_constraintdef(oid) as d from pg_constraint where conrelid = $1::regclass and conname = $2`,
              [tabla, `${tabla}_${sufijo}`],
            )
          )[0]?.d ?? "";
        const forma = (d: string) => ({
          permitidos: /'(\^\[[^']*(?:''[^']*)*\+\$)'/.exec(d)?.[1],
          largo: /BETWEEN \d+ AND \d+/.exec(d)?.[0],
        });
        const original = forma(await definicion("movimiento_caja", "motivo_ck"));
        expect(original.permitidos).toBeDefined();
        expect(forma(await definicion("diferencia_de_jornada_cerrada", "motivo_ck"))).toEqual(
          original,
        );
        expect(await definicion("diferencia_de_jornada_cerrada", "clave_ck")).toBe(
          (await definicion("movimiento_caja", "clave_ck")).replaceAll(
            "clave_idempotencia",
            "clave",
          ),
        );
        expect(await definicion("diferencia_de_jornada_cerrada", "huella_ck")).toBe(
          await definicion("movimiento_caja", "huella_ck"),
        );
      });
    });

    // -------------------------------------------------------------------------------------------
    describe("alta: la jornada, la sesión y el par medio-cuenta", () => {
      it("entra con la jornada de hoy sin jornada creada todavía, y con la de hoy ABIERTA; la entrada no toca ningún movimiento de caja ni el esperado de hoy", async () => {
        await conAppDe(b(), m, async (s) => {
          const antes = await cuenta<{ n: string }>(
            "select count(*)::text as n from movimiento_caja",
          );
          acepta(await insertar(s));
          await asegurarJornada(s, m, HOY);
          acepta(await insertar(s));
          const despues = await cuenta<{ n: string }>(
            "select count(*)::text as n from movimiento_caja",
          );
          expect(despues).toEqual(antes);
        });
      });

      it("la jornada a corregir tiene que estar CERRADA (EN_AUDITORIA, no); la sesión tiene que ser de esa jornada y de esa sucursal; una sesión inexistente se rechaza", async () => {
        await conAppDe(b(), m, async (s) => {
          check(
            await insertar(s, { jornada: "2026-10-02", sesion: sesionDeOtraJornada }),
            "diferencia_de_jornada_cerrada_jornada_no_cerrada",
          );
          check(
            await insertar(s, { sesion: sesionDeOtraJornada }),
            "diferencia_de_jornada_cerrada_sesion_invalida",
          );
          check(
            await insertar(s, { sesion: crypto.randomUUID() }),
            "diferencia_de_jornada_cerrada_sesion_invalida",
          );
          check(
            await insertar(s, { sucursalId: sucursalDos }),
            "diferencia_de_jornada_cerrada_sesion_invalida",
          );
        });
      });

      it("la jornada corregida tiene que ser ANTERIOR a la de entrada (su propia fecha como fecha de entrada se rechaza)", async () => {
        await conAppDe(b(), m, async (s) => {
          check(
            await insertar(s, { fechaDeRegistro: CORREGIDA }),
            "diferencia_de_jornada_cerrada_fecha_invalida",
          );
        });
      });

      it("el par medio-cuenta es el de un movimiento de caja: el efectivo no lleva cuenta; una terminal con tarjeta sí; un medio de otra empresa no existe", async () => {
        await conAppDe(b(), m, async (s) => {
          check(
            await insertar(s, { cuenta: esc.cuentas.terminal }),
            "diferencia_de_jornada_cerrada_cuenta_no_admitida",
          );
          acepta(
            await insertar(s, { medio: esc.medios.TARJETA_DEBITO, cuenta: esc.cuentas.terminal }),
          );
          check(
            await insertar(s, { medio: crypto.randomUUID() }),
            "diferencia_de_jornada_cerrada_medio_inexistente",
          );
        });
      });
    });

    // -------------------------------------------------------------------------------------------
    describe("importe, motivo, moneda e idempotencia", () => {
      it("el importe es con signo, distinto de cero y con tope; la moneda es ARS", async () => {
        await conAppDe(b(), m, async (s) => {
          acepta(await insertar(s, { importe: "250.50" }));
          acepta(await insertar(s, { importe: "-999999999.99" }));
          check(await insertar(s, { importe: "0" }), "diferencia_de_jornada_cerrada_importe_ck");
          check(await insertar(s, { importe: "0.00" }), "diferencia_de_jornada_cerrada_importe_ck");
          check(
            await insertar(s, { importe: "1000000000.00" }),
            "diferencia_de_jornada_cerrada_importe_ck",
          );
          check(await insertar(s, { moneda: "USD" }), "diferencia_de_jornada_cerrada_moneda_ck");
        });
      });

      it("el motivo es obligatorio: vacío, solo espacios, con espacios en los extremos, de más de 500 caracteres o con signos no permitidos se rechazan", async () => {
        await conAppDe(b(), m, async (s) => {
          for (const motivo of ["", "   ", " Diferencia", "Diferencia ", "x".repeat(501), "a<b>"]) {
            check(await insertar(s, { motivo }), "diferencia_de_jornada_cerrada_motivo_ck");
          }
          acepta(await insertar(s, { motivo: "x".repeat(500) }));
        });
      });

      it("la misma clave no entra dos veces, ni siquiera con otro importe: la base lo impide por clave única", async () => {
        await conAppDe(b(), m, async (s) => {
          const k = claveNueva();
          acepta(await insertar(s, { clave: k }));
          clave(await insertar(s, { clave: k }), "diferencia_de_jornada_cerrada_clave_uk");
          clave(
            await insertar(s, { clave: k, importe: "-1.00" }),
            "diferencia_de_jornada_cerrada_clave_uk",
          );
          check(await insertar(s, { clave: "corta" }), "diferencia_de_jornada_cerrada_clave_ck");
          check(await insertar(s, { huella: "xyz" }), "diferencia_de_jornada_cerrada_huella_ck");
        });
      });
    });

    // -------------------------------------------------------------------------------------------
    describe("la fecha de la jornada en la que entra (DEC-CAJ-116)", () => {
      it("con hoy sin cerrar, la fecha es la de hoy: mañana o ayer se rechazan", async () => {
        await conAppDe(b(), m, async (s) => {
          check(
            await insertar(s, { fechaDeRegistro: MANANA }),
            "diferencia_de_jornada_cerrada_fecha_invalida",
          );
          check(
            await insertar(s, { fechaDeRegistro: "2026-11-08" }),
            "diferencia_de_jornada_cerrada_fecha_invalida",
          );
          await asegurarJornada(s, m, HOY);
          acepta(await insertar(s));
          check(
            await insertar(s, { fechaDeRegistro: MANANA }),
            "diferencia_de_jornada_cerrada_fecha_invalida",
          );
        });
      });

      it("con hoy CERRADA, entra con la fecha de mañana y la de hoy se rechaza; la propia jornada de hoy se puede corregir desde mañana", async () => {
        await conAppDe(b(), m, async (s) => {
          const deHoy = (
            await abrirSesion(s, esc, { caja: await crearCaja(dueno, m, "Caja de hoy") })
          ).sesion;
          await cerrarHoy(s);
          check(await insertar(s), "diferencia_de_jornada_cerrada_fecha_invalida");
          const r = await insertar(s, { fechaDeRegistro: MANANA });
          acepta(r);
          acepta(await insertar(s, { jornada: HOY, sesion: deHoy, fechaDeRegistro: MANANA }));
        });
      });

      it("el corte del día: a las 01:30 de Buenos Aires con corte 04:00 la jornada de hoy es la de AYER; a las 04:30, la de ese día", async () => {
        await conAppDe(b(), m, async (s) => {
          // 2026-11-10T04:30Z = 01:30 del 10/11 en Buenos Aires: todavía es la jornada del 09/11.
          acepta(await insertar(s, { registradoEn: "2026-11-10T04:30:00Z", fechaDeRegistro: HOY }));
          check(
            await insertar(s, { registradoEn: "2026-11-10T04:30:00Z", fechaDeRegistro: MANANA }),
            "diferencia_de_jornada_cerrada_fecha_invalida",
          );
          // 2026-11-10T07:30Z = 04:30 del 10/11: ya es la jornada del 10/11.
          acepta(
            await insertar(s, { registradoEn: "2026-11-10T07:30:00Z", fechaDeRegistro: MANANA }),
          );
          check(
            await insertar(s, { registradoEn: "2026-11-10T07:30:00Z", fechaDeRegistro: HOY }),
            "diferencia_de_jornada_cerrada_fecha_invalida",
          );
        });
      });
    });

    // -------------------------------------------------------------------------------------------
    describe("solo inserción y aislamiento entre empresas", () => {
      it("ni la aplicación ni la dueña de la base modifican, borran o vacían una corrección ya guardada", async () => {
        let id = "";
        await conAppDe(b(), m, async (s) => {
          id = textoDe(await insertar(s, { clave: claveNueva() }), "id");
          expect((await s.confirmar()).ok).toBe(true);
        });
        for (const cambio of [
          "update diferencia_de_jornada_cerrada set importe = 1",
          "delete from diferencia_de_jornada_cerrada",
        ]) {
          await conAppDe(b(), m, async (s) => denegado(await s.intentar(cambio)));
        }
        for (const cambio of [
          "update diferencia_de_jornada_cerrada set importe = 1 where id = $1",
          "delete from diferencia_de_jornada_cerrada where id = $1",
          "truncate diferencia_de_jornada_cerrada",
        ]) {
          await dueno.query("begin");
          const e = await dueno.query(cambio, cambio.startsWith("trunc") ? [] : [id]).then(
            () => null,
            (x: { code?: string }) => x,
          );
          await dueno.query("rollback");
          // `truncate` de una tabla sin claves foráneas entrantes llega al disparador; los demás, también.
          expect(e, cambio).not.toBeNull();
        }
        expect(
          await cuenta("select 1 from diferencia_de_jornada_cerrada where id = $1", [id]),
        ).toHaveLength(1);
      });

      it("una empresa no ve las correcciones de otra, ni inserta a nombre de otra persona ni de otra empresa", async () => {
        await conAppDe(b(), otra, async (s) => {
          const r = await s.intentar(
            "select count(*)::int as n from diferencia_de_jornada_cerrada",
          );
          expect(r.ok && r.rows[0]?.["n"]).toBe(0);
        });
        await conAppDe(b(), m, async (s) => {
          // Otra persona como autora: la política de alta lo rechaza.
          denegado(await insertar(s, { persona: otra.persona }));
          // Una fila de la empresa ajena con el contexto de esta: ni la sesión ni la jornada de la otra empresa se ven.
          check(await insertar(s, {}, otra), "diferencia_de_jornada_cerrada_sesion_invalida");
        });
      });
    });

    // -------------------------------------------------------------------------------------------
    describe("la vía vieja: movimiento_caja.corrige_jornada", () => {
      it("un movimiento NUEVO con `corrige_jornada` ya no entra (restricción sin validar), aunque la jornada esté cerrada y sea anterior", async () => {
        await conAppDe(b(), m, async (s) => {
          const { sesion } = await abrirSesion(s, esc, {
            caja: await crearCaja(dueno, m, "Caja para la vía vieja"),
          });
          const r = await movimiento(s, esc, sesion, {
            clase: "AJUSTE",
            medio: "EFECTIVO",
            importe: "-20.00",
            motivo: "Corrige una jornada",
            corrigeJornada: CORREGIDA,
          });
          check(r, "movimiento_caja_sin_corrige_jornada_ck");
        });
      });
    });

    // -------------------------------------------------------------------------------------------
    describe("concurrencia: cerrar la jornada de hoy y registrar a la vez", () => {
      const conAislamiento = ["read committed", "serializable"] as const;

      for (const aislamiento of conAislamiento) {
        it(`(${aislamiento}) con el cierre de hoy en vuelo, la corrección ESPERA y, al cerrarse hoy, NO queda dentro de hoy: se rechaza la fecha de hoy y entra con la de mañana`, async () => {
          const mundo = await crearMundo(dueno);
          await dueno.query("update sucursal set hora_de_corte = '04:00' where empresa_id = $1", [
            mundo.empresa,
          ]);
          const e = await crearEscenario(dueno, mundo);
          const cajaVieja = await crearCaja(dueno, mundo, "Caja vieja");
          let sesionVieja = "";
          await conAppDe(b(), mundo, async (s) => {
            sesionVieja = (
              await abrirSesion(s, e, { caja: cajaVieja, abiertaEn: "2026-10-01T15:00:00Z" })
            ).sesion;
            await asegurarJornada(s, mundo, HOY);
            for (const [fecha, estado] of [
              [CORREGIDA, "EN_AUDITORIA"],
              [HOY, "EN_AUDITORIA"],
            ] as const) {
              acepta(
                await s.intentar(
                  `update jornada_de_sucursal set estado = $3, auditoria_iniciada_en = $4, auditoria_iniciada_por = $5
                  where empresa_id = $1 and fecha_negocio = $2`,
                  [mundo.empresa, fecha, estado, AHORA, mundo.persona],
                ),
              );
            }
            acepta(
              await s.intentar(
                `update jornada_de_sucursal set estado = 'CERRADA', cerrada_en = $2, cerrada_por = $3, huella_de_cierre = $4
                where empresa_id = $1 and fecha_negocio = $5`,
                [mundo.empresa, DESPUES, mundo.persona, HUELLA, CORREGIDA],
              ),
            );
            expect((await s.confirmar()).ok).toBe(true);
          });

          const intento = (c: Campos) =>
            conAppDe(
              b(),
              mundo,
              async (s) => {
                const r = await s.intentar(
                  `insert into diferencia_de_jornada_cerrada (empresa_id, sucursal_id, jornada_corregida, sesion_corregida_id, medio_de_pago_id, importe, motivo,
                                                            fecha_de_registro, registrado_por, registrado_en, clave, huella)
                 values ($1, $2, $3, $4, $5, -10, 'Diferencia', $6, $7, $8, $9, $10) returning id`,
                  [
                    mundo.empresa,
                    mundo.sucursal,
                    CORREGIDA,
                    sesionVieja,
                    e.medios.EFECTIVO,
                    c.fechaDeRegistro,
                    mundo.persona,
                    AHORA,
                    claveNueva(),
                    HUELLA,
                  ],
                );
                if (r.ok) await s.confirmar();
                return r;
              },
              mundo.persona,
              aislamiento,
            );

          // El cierre queda abierto con su bloqueo sobre la jornada de hoy; la corrección con la fecha de hoy llega mientras tanto.
          const cierre = await conAppDe(b(), mundo, async (cerrador) => {
            acepta(
              await cerrador.intentar(
                `update jornada_de_sucursal set estado = 'CERRADA', cerrada_en = $2, cerrada_por = $3, huella_de_cierre = $4
                where empresa_id = $1 and fecha_negocio = $5`,
                [mundo.empresa, DESPUES, mundo.persona, HUELLA, HOY],
              ),
            );
            const enVuelo = intento({ fechaDeRegistro: HOY });
            expect(await pidDeLaEspera()).toBeGreaterThan(0);
            expect((await cerrador.confirmar()).ok).toBe(true);
            return enVuelo;
          });
          // Nunca queda dentro de una jornada cerrada: o se rechaza la fecha (read committed) o la base manda reintentar (serializable).
          expect(cierre.ok).toBe(false);
          if (!cierre.ok) {
            expect(`${cierre.restriccion ?? ""} ${cierre.codigo}`).toMatch(
              /diferencia_de_jornada_cerrada_fecha_invalida|40001/,
            );
          }
          // El reintento recalcula: hoy está cerrada, así que entra con la fecha de mañana.
          acepta(await intento({ fechaDeRegistro: MANANA }));
          expect(
            await cuenta<{ fecha_de_registro: string }>(
              "select fecha_de_registro::text from diferencia_de_jornada_cerrada where empresa_id = $1",
              [mundo.empresa],
            ),
          ).toEqual([{ fecha_de_registro: MANANA }]);
        });
      }

      /** El pid de la conexión de la aplicación que está esperando un bloqueo sobre la jornada (la única en espera de esa base). */
      const pidDeLaEspera = async (): Promise<number> => {
        for (let i = 0; i < 500; i++) {
          const { rows } = await dueno.query<{ pid: number }>(
            `select pid from pg_stat_activity where wait_event_type = 'Lock' and datname = current_database() and query ilike '%diferencia_de_jornada_cerrada%' limit 1`,
          );
          if (rows[0]) return rows[0].pid;
          await new Promise((r) => setTimeout(r, 10));
        }
        return 0;
      };
    });
  },
);

// -------------------------------------------------------------------------------------------------
// Compatibilidad con lo viejo y reversión: sobre una base propia, con filas de ANTES de la migración
// -------------------------------------------------------------------------------------------------
describe.skipIf(base === null)("0152: compatibilidad con los ajustes viejos y reversión", () => {
  it("aplicada sobre una base con un ajuste viejo que corrige una jornada no falla ni lo toca; lo nuevo ya no entra; la reversión frena con correcciones y, sin ellas, deja todo como estaba", async () => {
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
      const existe = async () =>
        (
          await c.query<{ t: string | null }>(
            "select to_regclass('public.diferencia_de_jornada_cerrada')::text as t",
          )
        ).rows[0]?.t !== null;

      // Volver a «antes de 0152» (sin filas, la reversión no pierde nada y se puede repetir).
      expect(await existe()).toBe(true);
      expect(await correr(reversion)).toBeNull();
      expect(await correr(reversion)).toBeNull();
      expect(await existe()).toBe(false);
      expect(
        (await c.query("select 1 from migracion where nombre = $1", [MIGRACION])).rowCount,
      ).toBe(0);

      // Un ajuste «de antes» que corrige una jornada cerrada (la vía vieja, que entonces entraba).
      await c.query("update sucursal set hora_de_corte = '04:00'");
      const mundo = await crearMundo(c);
      await c.query("update sucursal set hora_de_corte = '04:00' where empresa_id = $1", [
        mundo.empresa,
      ]);
      const escenario = await crearEscenario(c, mundo);
      const caja = await crearCaja(c, mundo, "Caja de lo viejo");
      const cajaDeLaVieja = await crearCaja(c, mundo, "Caja de la jornada vieja");
      let sesion = "";
      let sesionVieja = "";
      await conAppDe(aparte.base, mundo, async (s) => {
        sesionVieja = (
          await abrirSesion(s, escenario, {
            caja: cajaDeLaVieja,
            abiertaEn: "2026-10-01T15:00:00Z",
          })
        ).sesion;
        sesion = (await abrirSesion(s, escenario, { caja })).sesion;
        for (const sql of [
          `update jornada_de_sucursal set estado = 'EN_AUDITORIA', auditoria_iniciada_en = '${AHORA}', auditoria_iniciada_por = '${mundo.persona}' where empresa_id = '${mundo.empresa}' and fecha_negocio = '${CORREGIDA}'`,
          `update jornada_de_sucursal set estado = 'CERRADA', cerrada_en = '${DESPUES}', cerrada_por = '${mundo.persona}', huella_de_cierre = '${HUELLA}' where empresa_id = '${mundo.empresa}' and fecha_negocio = '${CORREGIDA}'`,
        ]) {
          acepta(await s.intentar(sql));
        }
        acepta(
          await movimiento(s, escenario, sesion, {
            clase: "AJUSTE",
            medio: "EFECTIVO",
            importe: "-20.00",
            motivo: "Viejo",
            corrigeJornada: CORREGIDA,
          }),
        );
        expect((await s.confirmar()).ok).toBe(true);
      });
      const fotoDeLoViejo = async () =>
        JSON.stringify(
          (
            await c.query(
              `select id, sesion_id, clase, importe::text, motivo, corrige_jornada::text, registrado_por, registrado_en
                 from movimiento_caja where corrige_jornada is not null order by id`,
            )
          ).rows,
        );
      const antes = await fotoDeLoViejo();
      expect(JSON.parse(antes)).toHaveLength(1);

      // Aplicar la migración sobre esa fila: no falla y no la toca; la restricción queda sin validar.
      expect(await correr(migracion)).toBeNull();
      expect(await existe()).toBe(true);
      expect(await fotoDeLoViejo()).toBe(antes);
      expect(
        (
          await c.query<{ convalidated: boolean }>(
            "select convalidated from pg_constraint where conname = 'movimiento_caja_sin_corrige_jornada_ck'",
          )
        ).rows[0]?.convalidated,
      ).toBe(false);

      // Lo nuevo con `corrige_jornada` ya no entra; la corrección nueva sí, y entonces la reversión frena.
      await conAppDe(aparte.base, mundo, async (s) => {
        check(
          await movimiento(s, escenario, sesion, {
            clase: "AJUSTE",
            medio: "EFECTIVO",
            importe: "-5.00",
            motivo: "Nuevo",
            corrigeJornada: CORREGIDA,
          }),
          "movimiento_caja_sin_corrige_jornada_ck",
        );
        acepta(
          await s.intentar(
            `insert into diferencia_de_jornada_cerrada (empresa_id, sucursal_id, jornada_corregida, sesion_corregida_id, medio_de_pago_id, importe, motivo,
                                                        fecha_de_registro, registrado_por, registrado_en, clave, huella)
             values ($1, $2, $3, $4, $5, -5, 'Nuevo', $6, $7, $8, $9, $10)`,
            [
              mundo.empresa,
              mundo.sucursal,
              CORREGIDA,
              sesionVieja,
              escenario.medios.EFECTIVO,
              HOY,
              mundo.persona,
              AHORA,
              claveNueva(),
              HUELLA,
            ],
          ),
        );
        expect((await s.confirmar()).ok).toBe(true);
      });
      const frenada = await correr(reversion);
      expect(frenada).toMatch(/hay 1 diferencias de jornada cerrada registradas/);
      expect(await existe()).toBe(true);
      expect(await fotoDeLoViejo()).toBe(antes);
    } finally {
      await c.end();
      await aparte.destruir();
    }
  });
});
