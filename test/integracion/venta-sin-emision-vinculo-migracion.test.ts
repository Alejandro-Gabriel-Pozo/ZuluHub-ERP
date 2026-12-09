import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { abrirSesion, cobrar, crearCaja, type Escenario } from "./caja-apoyo";
import { crearBaseAparte } from "./entorno";
import { acepta, check, conAppDe, crearMundo, type Mundo } from "./fiscal-apoyo";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";
import { cargarCompleta, armarEmpresa, cabecera, type Empresa } from "./venta-sin-emision-apoyo";

/**
 * Migración 0157 (CVC-4a): el vínculo de un comprobante con los cobros de caja. SQL directo con el rol de la aplicación sobre una base propia: lo que la base impide aunque el código no lo mire (un vínculo que cambia, que se borra,
 * a nombre de otra persona, un comprobante sin medio ni cobros), y la reversión.
 * Previene: un vínculo que se reescribe en vez de desvincularse, una factura sin medio y sin cobros que confirma, y una reversión que borre cobros vinculados o deje un comprobante sin su medio.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const MIGRACION = "0157_vinculo_de_cobros_de_venta_cargada.sql";
const REVERSION = "reversiones/0157_revertir_vinculo_de_cobros_de_venta_cargada.sql";

describe.skipIf(base === null)(
  "migración 0157: vínculo con los cobros de caja (SQL directo)",
  () => {
    let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
    let dueno: pg.Client;
    let m: Mundo;
    let e: Empresa;
    let esc: Escenario;
    let sesion: string;
    const b = () => propia.base;

    beforeAll(async () => {
      if (base === null) return;
      propia = await crearBaseAparte(base);
      dueno = new pg.Client({ connectionString: propia.base.dueno });
      await dueno.connect();
      m = await crearMundo(dueno);
      e = await armarEmpresa(dueno, m);
      // El medio de efectivo ya lo creó `armarEmpresa` (uno por empresa): el escenario de caja solo necesita ese y una caja.
      esc = {
        m,
        medios: { EFECTIVO: e.medio } as unknown as Escenario["medios"],
        cuentas: { terminal: "", qr: "", banco: "" },
        caja: await crearCaja(dueno, m, "Caja 1"),
      };
      sesion = await conAppDe(b(), m, async (s) => {
        const abierta = await abrirSesion(s, esc);
        await s.confirmar();
        return abierta.sesion;
      });
    });
    afterAll(async () => {
      await dueno.end();
      await propia.destruir();
    });

    /** Un cobro en efectivo de caja, y un comprobante REGISTRADO con medio (ya confirmados). */
    async function cobroYComprobante(
      importe = "1210.00",
    ): Promise<{ cobro: string; comprobante: string }> {
      return conAppDe(b(), m, async (s) => {
        const cobro = await cobrar(s, esc, sesion, { medio: "EFECTIVO", importe });
        const comprobante = await cargarCompleta(s, e);
        expect((await s.confirmar()).ok).toBe(true);
        return { cobro, comprobante };
      });
    }
    const vincularSql = (cobro: string, comprobante: string, importe = "100.00") =>
      conAppDe(b(), m, async (s) => {
        const r = await s.intentar(
          `insert into vinculo_de_cobro_de_venta_cargada (empresa_id, comprobante_id, cobro_id, importe_cubierto, vinculado_por) values ($1, $2, $3, $4, $5) returning id`,
          [m.empresa, comprobante, cobro, importe, m.persona],
        );
        if (r.ok) await s.confirmar();
        return r;
      });

    it("un vínculo solo cambia al desvincularse: ni el importe ni el cobro se reescriben; desvincula la persona del contexto y no vuelve a estar vigente", async () => {
      const { cobro, comprobante } = await cobroYComprobante();
      acepta(await vincularSql(cobro, comprobante));
      await conAppDe(b(), m, async (s) => {
        // El importe no está entre las columnas que la aplicación puede cambiar (permiso por columna).
        const importe = await s.intentar(
          "update vinculo_de_cobro_de_venta_cargada set importe_cubierto = 1 where comprobante_id = $1",
          [comprobante],
        );
        expect(importe.ok).toBe(false);
        const otra = (
          await dueno.query<{ id: string }>(
            "insert into persona (email) values ($1) returning id",
            [`v-${Date.now()}@prueba.test`],
          )
        ).rows[0]?.id as string;
        expect(
          check(
            await s.intentar(
              "update vinculo_de_cobro_de_venta_cargada set vigente = false, desvinculado_por = $2, motivo_de_desvinculacion = 'Prueba' where comprobante_id = $1",
              [comprobante, otra],
            ),
            "vcvc_desvinculado_por",
          ),
        ).toBeUndefined();
        acepta(
          await s.intentar(
            "update vinculo_de_cobro_de_venta_cargada set vigente = false, desvinculado_por = $2, motivo_de_desvinculacion = 'Prueba' where comprobante_id = $1",
            [comprobante, m.persona],
          ),
        );
        expect(
          check(
            await s.intentar(
              "update vinculo_de_cobro_de_venta_cargada set vigente = true, desvinculado_por = null, motivo_de_desvinculacion = null where comprobante_id = $1",
              [comprobante],
            ),
            "vcvc_desvinculado_inmutable",
          ),
        ).toBeUndefined();
      });
    });

    it("aunque el dueño de la base lo intente, un vínculo no cambia de importe ni de cobro (disparador)", async () => {
      const { cobro, comprobante } = await cobroYComprobante();
      acepta(await vincularSql(cobro, comprobante));
      await expect(
        dueno.query(
          "update vinculo_de_cobro_de_venta_cargada set importe_cubierto = 1 where comprobante_id = $1",
          [comprobante],
        ),
      ).rejects.toMatchObject({ constraint: "vcvc_inmutable" });
    });

    it("no se borra ni se vacía (sin permiso) y un vínculo «a nombre de otra persona» lo rechaza la política de alta", async () => {
      const { cobro, comprobante } = await cobroYComprobante();
      acepta(await vincularSql(cobro, comprobante));
      await conAppDe(b(), m, async (s) => {
        const borrar = await s.intentar(
          "delete from vinculo_de_cobro_de_venta_cargada where comprobante_id = $1",
          [comprobante],
        );
        expect(borrar.ok).toBe(false);
      });
      const { cobro: otroCobro, comprobante: otroComprobante } = await cobroYComprobante();
      const ajeno = (
        await dueno.query<{ id: string }>("insert into persona (email) values ($1) returning id", [
          `w-${Date.now()}@prueba.test`,
        ])
      ).rows[0]?.id as string;
      await conAppDe(b(), m, async (s) => {
        const r = await s.intentar(
          `insert into vinculo_de_cobro_de_venta_cargada (empresa_id, comprobante_id, cobro_id, importe_cubierto, vinculado_por) values ($1, $2, $3, 10, $4)`,
          [m.empresa, otroComprobante, otroCobro, ajeno],
        );
        expect(r.ok).toBe(false);
      });
    });

    it("un comprobante REGISTRADO sin medio ni «a cuenta» no confirma sin un cobro vinculado; con uno, sí; un pendiente no lleva medio", async () => {
      await conAppDe(b(), m, async (s) => {
        const id = await cargarCompleta(s, e, { medio: null, aCuenta: false });
        expect(check(await s.confirmar(), "cvc_c_sin_medio_ni_cobros")).toBeUndefined();
        expect(id).toBeTruthy();
      });
      await conAppDe(b(), m, async (s) => {
        expect(
          check(
            await cabecera(s, e, { estado: "PENDIENTE_DE_COMPLETAR", medio: e.medio }),
            "cvc_c_medio_pendiente_ck",
          ),
        ).toBeUndefined();
      });
    });

    describe("reversión", () => {
      it("frena si hay vínculos o un registrado sin medio que dependa de ellos; sin eso restituye el CHECK de 0154, se puede repetir y reaplicar", async () => {
        const reversion = await readFile(join(CARPETA_DE_MIGRACIONES, REVERSION), "utf8");
        const migracion = await readFile(join(CARPETA_DE_MIGRACIONES, MIGRACION), "utf8");
        // Hay vínculos de las pruebas anteriores.
        await expect(dueno.query(reversion)).rejects.toThrow(/tiene \d+ filas/);
        // Sin vínculos pero con un registrado sin medio ni «a cuenta» (derivado): tampoco.
        const { cobro, comprobante } = await cobroYComprobante();
        await dueno.query("alter table comprobante_de_venta_cargado disable trigger user");
        await dueno.query(
          "update comprobante_de_venta_cargado set medio_de_pago_id = null, a_cuenta = false where id = $1",
          [comprobante],
        );
        await dueno.query("alter table comprobante_de_venta_cargado enable trigger user");
        expect(cobro).toBeTruthy();
        await dueno.query("alter table vinculo_de_cobro_de_venta_cargada disable trigger user");
        await dueno.query("delete from vinculo_de_cobro_de_venta_cargada");
        await dueno.query("alter table vinculo_de_cobro_de_venta_cargada enable trigger user");
        await expect(dueno.query(reversion)).rejects.toThrow(/registrados sin medio/);
        await dueno.query("alter table comprobante_de_venta_cargado disable trigger user");
        await dueno.query(
          "update comprobante_de_venta_cargado set a_cuenta = true where estado = 'REGISTRADO' and medio_de_pago_id is null and not a_cuenta",
        );
        await dueno.query("alter table comprobante_de_venta_cargado enable trigger user");
        await dueno.query(reversion);
        await dueno.query(reversion);
        const tabla = async () =>
          (
            await dueno.query<{ t: string | null }>(
              "select to_regclass('public.vinculo_de_cobro_de_venta_cargada')::text as t",
            )
          ).rows[0]?.t;
        expect(await tabla()).toBeNull();
        expect(
          (await dueno.query("select 1 from migracion where nombre = $1", [MIGRACION])).rowCount,
        ).toBe(0);
        // Con la restricción de 0154 restituida, un registrado sin medio ni «a cuenta» se rechaza al insertar.
        await conAppDe(b(), m, async (s) => {
          expect(
            check(await cabecera(s, e, { medio: null }), "cvc_c_medio_pendiente_ck"),
          ).toBeUndefined();
        });
        await dueno.query(migracion);
        expect(await tabla()).not.toBeNull();
      });
    });
  },
);
