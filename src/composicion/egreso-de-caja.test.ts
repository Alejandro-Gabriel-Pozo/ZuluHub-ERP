import { describe, expect, it } from "vitest";
import { CATALOGO_DE_MODULOS } from "../capacidades/modulos/catalogo";
import type { ContextoOperativo } from "../contexto/contexto";
import type { TxDeCompras } from "../modulos/compras/publico";
import { crearEgresoDeCaja } from "./egreso-de-caja";
import { crearIngresoDeCaja } from "./ingreso-de-caja";

const REGLAS = { catalogo: CATALOGO_DE_MODULOS };

/** El puerto falla cerrado si la transacción de compras no trae las piezas de caja: nunca se paga sin descontar. */
describe("egreso de caja para compras (composición)", () => {
  const contexto = {
    empresaId: "e",
    personaId: "p",
    ahora: new Date(),
  } as unknown as ContextoOperativo;
  const autorizacionCon = (activados: readonly string[], habilitados = activados) => ({
    delActor: () =>
      Promise.resolve({ modulosActivados: activados, modulosHabilitados: habilitados }),
  });
  const sinCaja = { autorizacion: autorizacionCon(["caja"]) } as unknown as TxDeCompras;
  const egreso = { cajaId: "c", sucursalId: "s", pagoId: "x", importe: "10.00", motivo: "Pago" };

  it("registrar aborta antes de escribir si la transacción no trae la caja", async () => {
    await expect(
      crearEgresoDeCaja(REGLAS).registrar(sinCaja, contexto, {
        cajaId: "c",
        sucursalId: "s",
        pagoId: "x",
        importe: "10.00",
        motivo: "Pago",
      }),
    ).rejects.toThrow(/no trae la pieza de caja «movimientos»/);
  });

  it("anular aborta igual", async () => {
    await expect(
      crearEgresoDeCaja(REGLAS).anular(sinCaja, contexto, { pagoId: "x", motivo: "Error" }),
    ).rejects.toThrow(/no trae la pieza de caja/);
  });

  it.each([
    ["apagado", [], [], "MODULO_NO_ACTIVO"],
    ["fuera del plan (solo lectura)", ["caja"], [], "MODULO_EN_SOLO_LECTURA"],
    ["en el plan pero sin activar", [], ["caja"], "MODULO_NO_ACTIVO"],
  ])(
    "con el módulo Caja %s no sale efectivo y no se toca la caja",
    async (_, activados, habilitados, error) => {
      const tx = {
        autorizacion: autorizacionCon(activados, habilitados),
      } as unknown as TxDeCompras;
      expect(await crearEgresoDeCaja(REGLAS).registrar(tx, contexto, egreso)).toEqual({
        ok: false,
        error,
      });
    },
  );

  it("nombra la pieza que falta, una por una", async () => {
    const piezas = ["movimientos", "sesiones", "cajas", "mediosDePago", "cobros"];
    for (const falta of piezas) {
      const tx = Object.fromEntries(piezas.filter((p) => p !== falta).map((p) => [p, {}]));
      await expect(
        crearEgresoDeCaja(REGLAS).anular(tx as unknown as TxDeCompras, contexto, {
          pagoId: "x",
          motivo: "Error",
        }),
      ).rejects.toThrow(new RegExp(`«${falta}»`));
    }
  });
});

describe("ingreso de caja para compras (composición)", () => {
  const contexto = { empresaId: "e", personaId: "p", ahora: new Date() } as ContextoOperativo;
  const entrada = { cajaId: "c", reintegroId: "r", importe: "10.00", motivo: "Reintegro" };

  it.each([
    ["apagado", [], [], "MODULO_NO_ACTIVO"],
    ["fuera del plan (solo lectura)", ["caja"], [], "MODULO_EN_SOLO_LECTURA"],
  ])(
    "con el módulo Caja %s no entra efectivo y no se toca la caja",
    async (_, activados, habilitados, error) => {
      const piezas = ["movimientos", "sesiones", "cajas", "mediosDePago", "cobros"];
      const tx = {
        ...Object.fromEntries(piezas.map((p) => [p, {}])),
        autorizacion: {
          delActor: () =>
            Promise.resolve({ modulosActivados: activados, modulosHabilitados: habilitados }),
        },
      } as unknown as TxDeCompras;
      expect(await crearIngresoDeCaja(REGLAS).registrar(tx, contexto, entrada)).toEqual({
        ok: false,
        error,
      });
    },
  );
});
