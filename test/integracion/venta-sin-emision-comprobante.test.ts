import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { claveNueva } from "./caja-apoyo";
import { crearBaseAparte } from "./entorno";
import { acepta, check, clave, conAppDe, crearMundo, referencia, type Mundo } from "./fiscal-apoyo";
import type { SesionDePrueba } from "./sesiones";
import {
  HOY,
  armarEmpresa,
  cabecera,
  cargarCompleta,
  idDe,
  importe,
  linea,
  numeroNuevo,
  pendienteDelDueno,
  type Empresa,
} from "./venta-sin-emision-apoyo";

/**
 * Migración 0154 (CVC-1): el comprobante cargado, sus notas, sus estados y la coherencia con las líneas y los importes por alícuota. SQL directo con el rol de la aplicación sobre una base propia.
 * Previene: dos cargas del mismo número (o la misma clave) que dupliquen, un comprobante en otra sucursal que la de su punto o contra un punto inactivo, una nota que no corresponde a su factura
 * o que acredita de más, una factura anulada con notas vigentes, un estado que se reescribe, y una cabecera REGISTRADA que no cierra con sus líneas (rollback de TODO al confirmar).
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

describe.skipIf(base === null)("migración 0154: comprobante de venta cargado (SQL directo)", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let dueno: pg.Client;
  let m: Mundo;
  let e: Empresa;
  const b = () => propia.base;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    m = await crearMundo(dueno);
    e = await armarEmpresa(dueno, m);
  });
  afterAll(async () => {
    await dueno.end();
    await propia.destruir();
  });

  const anular = (s: SesionDePrueba, id: string, persona: string = m.persona) =>
    s.intentar(
      `update comprobante_de_venta_cargado set estado = 'ANULADO', anulado_por = $2, anulado_en = now(), motivo_de_anulacion = 'Prueba' where id = $1`,
      [id, persona],
    );
  const cuantos = async (donde: string, p: unknown[] = []): Promise<number> =>
    (
      await dueno.query<{ n: number }>(
        `select count(*)::int as n from comprobante_de_venta_cargado where ${donde}`,
        p,
      )
    ).rows[0]?.n as number;

  describe("alta", () => {
    it("una factura completa entra y se confirma", async () => {
      await conAppDe(b(), m, async (s) => {
        const id = await cargarCompleta(s, e);
        expect((await s.confirmar()).ok).toBe(true);
        expect(await cuantos("id = $1 and estado = 'REGISTRADO'", [id])).toBe(1);
      });
    });

    it("el mismo número en el mismo punto y tipo no entra dos veces (23505); anulado, el número queda libre", async () => {
      await conAppDe(b(), m, async (s) => {
        const numero = numeroNuevo();
        const primero = await cargarCompleta(s, e, { numero });
        expect(clave(await cabecera(s, e, { numero }), "cvc_c_duplicado_uk")).toBeUndefined();
        acepta(await anular(s, primero));
        acepta(await cabecera(s, e, { numero }));
      });
    });

    it("idempotencia: la misma clave dos veces deja un solo comprobante (23505 en la segunda)", async () => {
      await conAppDe(b(), m, async (s) => {
        const k = claveNueva();
        acepta(await cabecera(s, e, { clave: k }));
        expect(clave(await cabecera(s, e, { clave: k }), "cvc_c_clave_uk")).toBeUndefined();
      });
    });

    it("la sucursal tiene que ser la del punto (clave foránea compuesta, 23503)", async () => {
      await conAppDe(b(), m, async (s) => {
        expect(
          referencia(await cabecera(s, e, { sucursal: e.otraSucursal }), "cvc_c_punto_fkey"),
        ).toBeUndefined();
        acepta(await cabecera(s, e, { punto: e.puntoDeOtraSucursal, sucursal: e.otraSucursal }));
      });
    });

    it("contra un punto INACTIVO no entra (los ya cargados no se tocan)", async () => {
      await conAppDe(b(), m, async (s) => {
        const antes = await cargarCompleta(s, e);
        acepta(
          await s.intentar(
            `update punto_de_venta_externo set estado = 'INACTIVO', desactivado_por = $2 where id = $1`,
            [e.punto, m.persona],
          ),
        );
        expect(check(await cabecera(s, e), "cvc_c_punto_inactivo")).toBeUndefined();
        const sigue = await s.intentar(
          `select count(*)::int as n from comprobante_de_venta_cargado where id = $1`,
          [antes],
        );
        expect(sigue.ok && sigue.rows[0]).toEqual({ n: 1 });
      });
    });

    it("medio: inexistente se rechaza; «a cuenta» excluye medio; el pendiente no lleva medio", async () => {
      await conAppDe(b(), m, async (s) => {
        const r = await cabecera(s, e, { medio: "00000000-0000-4000-8000-000000000000" });
        expect(check(r, "comprobante_de_venta_cargado_medio_inexistente")).toBeUndefined();
        expect(
          check(
            await cabecera(s, e, { aCuenta: true, medio: e.medio }),
            "cvc_c_medio_exclusivo_ck",
          ),
        ).toBeUndefined();
        // Un pendiente no lleva medio ni «a cuenta». Un registrado sin ninguno de los dos deriva su medio de los cobros vinculados (0157): la base lo verifica al confirmar (ver venta-sin-emision-vinculos.test.ts).
        expect(
          check(
            await cabecera(s, e, { estado: "PENDIENTE_DE_COMPLETAR", medio: e.medio }),
            "cvc_c_medio_pendiente_ck",
          ),
        ).toBeUndefined();
        acepta(await cabecera(s, e, { aCuenta: true }));
      });
    });

    it("el total tiene que cerrar con el desglose; el CAE, 14 dígitos; su vencimiento, solo con CAE", async () => {
      await conAppDe(b(), m, async (s) => {
        expect(
          check(await cabecera(s, e, { total: "1211.00" }), "cvc_c_desglose_ck"),
        ).toBeUndefined();
        const conCae = (cae: string | null, venc: string | null) =>
          s.intentar(
            `insert into comprobante_de_venta_cargado (empresa_id, punto_de_venta_externo_id, sucursal_id, clase, tipo, numero, fecha_del_comprobante, neto_gravado, no_gravado,
                exento, iva, total, medio_de_pago_id, cae, cae_vencimiento, clave_idempotencia, huella, registrado_por)
             values ($1, $2, $3, 'FACTURA', 'FACTURA_A', $4, $5, 1000, 0, 0, 210, 1210, $6, $7, $8, $9, $10, $11)`,
            [
              m.empresa,
              e.punto,
              e.sucursal,
              numeroNuevo(),
              HOY,
              e.medio,
              cae,
              venc,
              claveNueva(),
              "a".repeat(64),
              m.persona,
            ],
          );
        expect(check(await conCae("1234", null), "cvc_c_cae_ck")).toBeUndefined();
        expect(check(await conCae(null, "2026-12-01"), "cvc_c_cae_venc_ck")).toBeUndefined();
        acepta(await conCae("12345678901234", "2026-12-01"));
      });
    });
  });

  describe("notas", () => {
    it("una factura no apunta a otra; una nota de crédito exige factura; la letra, el punto y la fecha de la nota son los de su factura", async () => {
      await conAppDe(b(), m, async (s) => {
        const f = await cargarCompleta(s, e);
        expect(
          check(await cabecera(s, e, { asociada: f }), "cvc_c_factura_sin_asociada_ck"),
        ).toBeUndefined();
        const nc = { clase: "NOTA_DE_CREDITO", tipo: "NOTA_CREDITO_A" };
        expect(check(await cabecera(s, e, nc), "cvc_c_nota_ck")).toBeUndefined();
        expect(
          check(
            await cabecera(s, e, { ...nc, tipo: "NOTA_CREDITO_B", asociada: f }),
            "cvc_c_nota_factura_ck",
          ),
        ).toBeUndefined();
        expect(
          check(
            await cabecera(s, e, {
              ...nc,
              asociada: f,
              punto: e.puntoDeOtraSucursal,
              sucursal: e.otraSucursal,
            }),
            "cvc_c_nota_factura_ck",
          ),
        ).toBeUndefined();
        expect(
          check(
            await cabecera(s, e, { ...nc, asociada: f, fecha: "2026-11-01" }),
            "cvc_c_nota_factura_ck",
          ),
        ).toBeUndefined();
        acepta(await cabecera(s, e, { ...nc, asociada: f }));
      });
    });

    it("una nota no apunta a otra nota ni a una factura anulada", async () => {
      await conAppDe(b(), m, async (s) => {
        const f = await cargarCompleta(s, e);
        const nc = { clase: "NOTA_DE_CREDITO", tipo: "NOTA_CREDITO_A" };
        const nota = idDe(
          await cabecera(s, e, {
            ...nc,
            asociada: f,
            total: "121.00",
            neto: "100.00",
            iva: "21.00",
          }),
        );
        expect(
          check(await cabecera(s, e, { ...nc, asociada: nota }), "cvc_c_nota_factura_ck"),
        ).toBeUndefined();
        const anulada = await cargarCompleta(s, e);
        acepta(await anular(s, anulada));
        expect(
          check(await cabecera(s, e, { ...nc, asociada: anulada }), "cvc_c_nota_factura_ck"),
        ).toBeUndefined();
      });
    });

    it("las notas de crédito vigentes no suman más que la factura (una anulada devuelve su saldo); la nota de débito no tiene tope", async () => {
      await conAppDe(b(), m, async (s) => {
        const f = await cargarCompleta(s, e);
        const nc = { clase: "NOTA_DE_CREDITO", tipo: "NOTA_CREDITO_A", asociada: f };
        const parte = { neto: "500.00", iva: "105.00", total: "605.00" };
        const primera = idDe(await cabecera(s, e, { ...nc, ...parte }));
        acepta(await cabecera(s, e, { ...nc, ...parte }));
        expect(
          check(
            await cabecera(s, e, { ...nc, total: "0.01", neto: "0.01", iva: "0.00" }),
            "cvc_c_nc_saldo_ck",
          ),
        ).toBeUndefined();
        acepta(await anular(s, primera));
        acepta(await cabecera(s, e, { ...nc, ...parte }));
        acepta(
          await cabecera(s, e, {
            clase: "NOTA_DE_DEBITO",
            tipo: "NOTA_DEBITO_A",
            asociada: f,
            total: "99999.00",
            neto: "82644.63",
            iva: "17354.37",
          }),
        );
      });
    });
  });

  describe("estados", () => {
    it("un anulado no cambia más; un registrado no cambia nada sin cambiar de estado; no vuelve a pendiente; anular deja a la persona del contexto", async () => {
      await conAppDe(b(), m, async (s) => {
        const id = await cargarCompleta(s, e);
        const otra = (
          await dueno.query<{ id: string }>(
            "insert into persona (email) values ($1) returning id",
            [`o-${numeroNuevo()}@prueba.test`],
          )
        ).rows[0]?.id as string;
        const mismo = await s.intentar(
          `update comprobante_de_venta_cargado set a_cuenta = true, medio_de_pago_id = null where id = $1`,
          [id],
        );
        expect(check(mismo, "comprobante_de_venta_cargado_inmutable")).toBeUndefined();
        const total = await s.intentar(
          `update comprobante_de_venta_cargado set total = 1 where id = $1`,
          [id],
        );
        expect(total.ok).toBe(false);
        const vuelve = await s.intentar(
          `update comprobante_de_venta_cargado set estado = 'PENDIENTE_DE_COMPLETAR' where id = $1`,
          [id],
        );
        expect(check(vuelve, "comprobante_de_venta_cargado_transicion_invalida")).toBeUndefined();
        expect(
          check(await anular(s, id, otra), "comprobante_de_venta_cargado_anulado_por"),
        ).toBeUndefined();
        acepta(await anular(s, id));
        expect(
          check(await anular(s, id), "comprobante_de_venta_cargado_anulado_inmutable"),
        ).toBeUndefined();
        const pisar = await s.intentar(
          `update comprobante_de_venta_cargado set motivo_de_anulacion = 'Otro' where id = $1`,
          [id],
        );
        expect(check(pisar, "comprobante_de_venta_cargado_anulado_inmutable")).toBeUndefined();
      });
    });

    it("una factura con notas (de crédito o de débito) vigentes no se anula; primero las notas", async () => {
      await conAppDe(b(), m, async (s) => {
        const f = await cargarCompleta(s, e);
        const nd = idDe(
          await cabecera(s, e, { clase: "NOTA_DE_DEBITO", tipo: "NOTA_DEBITO_A", asociada: f }),
        );
        expect(check(await anular(s, f), "cvc_c_factura_con_notas")).toBeUndefined();
        acepta(await anular(s, nd));
        acepta(await anular(s, f));
      });
    });
  });

  describe("coherencia con las líneas y los importes (se verifica al confirmar)", () => {
    const rechazaAlConfirmar = async (
      restriccion: string,
      armar: (s: SesionDePrueba) => Promise<string>,
    ) => {
      const numero = numeroNuevo();
      await conAppDe(b(), m, async (s) => {
        const id = await armar(s);
        expect(id).toBeTruthy();
        const r = await s.confirmar();
        expect(r.ok).toBe(false);
        if (!r.ok) expect(r.restriccion).toBe(restriccion);
      });
      expect(numero).toBeGreaterThan(0);
    };

    it("sin líneas: se deshace TODO, cabecera incluida", async () => {
      let id = "";
      await rechazaAlConfirmar("cvc_c_lineas_cierran_ck", async (s) => {
        id = idDe(await cabecera(s, e));
        return id;
      });
      expect(await cuantos("id = $1", [id])).toBe(0);
    });

    it("con líneas que no suman el neto: se deshace TODO", async () => {
      let id = "";
      await rechazaAlConfirmar("cvc_c_lineas_cierran_ck", async (s) => {
        id = idDe(await cabecera(s, e));
        acepta(await linea(s, e, id, 1, "21", "900.00", "189.00"));
        acepta(await importe(s, e, id, "21", "900.00", "189.00"));
        return id;
      });
      expect(await cuantos("id = $1", [id])).toBe(0);
    });

    it("con importes por alícuota que no coinciden con las líneas: se deshace TODO", async () => {
      let id = "";
      await rechazaAlConfirmar("cvc_c_importes_cierran_ck", async (s) => {
        id = idDe(await cabecera(s, e));
        acepta(await linea(s, e, id, 1, "21", "1000.00", "210.00"));
        acepta(await importe(s, e, id, "21", "1000.00", "200.00"));
        return id;
      });
      expect(await cuantos("id = $1", [id])).toBe(0);
    });

    it("una línea sin IVA en alícuota 0 / exento / no gravado: el IVA tiene que ser cero (23514)", async () => {
      await conAppDe(b(), m, async (s) => {
        const id = idDe(await cabecera(s, e));
        expect(
          check(await linea(s, e, id, 1, "EXENTO", "100.00", "21.00"), "lvc_iva_alicuota_ck"),
        ).toBeUndefined();
      });
    });

    it("una línea no entra en otra transacción que la de su cabecera", async () => {
      let id = "";
      await conAppDe(b(), m, async (s) => {
        id = await cargarCompleta(s, e);
        expect((await s.confirmar()).ok).toBe(true);
      });
      await conAppDe(b(), m, async (s) => {
        const r = await linea(s, e, id, 2, "21", "1.00", "0.21");
        expect(check(r, "linea_de_venta_cargada_cabecera_confirmada")).toBeUndefined();
      });
    });
  });

  describe("completar un pendiente (creado en otra transacción)", () => {
    it("PENDIENTE→REGISTRADO con el desglose, las líneas y los importes en una sola transacción; completado_en lo fija la base", async () => {
      const id = await pendienteDelDueno(dueno, e);
      await conAppDe(b(), m, async (s) => {
        const sinQuien = await s.intentar(
          `update comprobante_de_venta_cargado set estado = 'REGISTRADO', neto_gravado = 1000, no_gravado = 0, exento = 0, iva = 210, medio_de_pago_id = $2 where id = $1`,
          [id, e.medio],
        );
        expect(
          check(sinQuien, "comprobante_de_venta_cargado_completado_obligatorio"),
        ).toBeUndefined();
        acepta(
          await s.intentar(
            `update comprobante_de_venta_cargado set estado = 'REGISTRADO', neto_gravado = 1000, no_gravado = 0, exento = 0, iva = 210, medio_de_pago_id = $2,
               completado_por = $3, completado_en = '2001-01-01T00:00:00Z' where id = $1`,
            [id, e.medio, m.persona],
          ),
        );
        acepta(await linea(s, e, id, 1, "21", "1000.00", "210.00"));
        acepta(await importe(s, e, id, "21", "1000.00", "210.00"));
        expect((await s.confirmar()).ok).toBe(true);
      });
      const fila = await dueno.query<{ ahora: boolean; estado: string }>(
        `select completado_en > now() - interval '5 minutes' as ahora, estado from comprobante_de_venta_cargado where id = $1`,
        [id],
      );
      expect(fila.rows[0]).toEqual({ ahora: true, estado: "REGISTRADO" });
    });

    it("el dato de ARCA no se edita al completar y, completado sin líneas, se deshace TODO", async () => {
      const id = await pendienteDelDueno(dueno, e);
      await conAppDe(b(), m, async (s) => {
        const total = await s.intentar(
          `update comprobante_de_venta_cargado set estado = 'REGISTRADO', total = 1, neto_gravado = 1, no_gravado = 0, exento = 0, iva = 0, medio_de_pago_id = $2, completado_por = $3 where id = $1`,
          [id, e.medio, m.persona],
        );
        expect(total.ok).toBe(false);
        acepta(
          await s.intentar(
            `update comprobante_de_venta_cargado set estado = 'REGISTRADO', neto_gravado = 1000, no_gravado = 0, exento = 0, iva = 210, medio_de_pago_id = $2, completado_por = $3 where id = $1`,
            [id, e.medio, m.persona],
          ),
        );
        const r = await s.confirmar();
        expect(!r.ok && r.restriccion).toBe("cvc_c_lineas_cierran_ck");
      });
      expect(await cuantos("id = $1 and estado = 'PENDIENTE_DE_COMPLETAR'", [id])).toBe(1);
    });
  });
});
