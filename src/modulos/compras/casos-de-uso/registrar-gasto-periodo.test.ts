import { describe, expect, it } from "vitest";
import type { ContextoOperativo } from "../../../contexto/contexto";
import type { DependenciasDeCompras, TxDeCompras } from "./contrato";
import type { GastoPedido } from "../dominio/gasto";
import { registrarGastoEnTx } from "./registrar-gasto";

/**
 * PERIODO-1b (DEC-COM-056): la ventana del período la hace cumplir `registrarGastoEnTx` (el acto que usan `registrarGasto` y cualquier otro llamador), SIN tocar la base: con una transacción que explota al primer acceso,
 * un período fuera de la ventana vuelve `PERIODO_INVALIDO` y uno dentro de la ventana sigue adelante (y entonces sí toca la transacción). El «hoy» sale del reloj del contexto, en hora de Argentina (UTC-3).
 */
const TX_QUE_NO_SE_TOCA = new Proxy(
  {},
  {
    get() {
      throw new Error("la transacción se tocó");
    },
  },
) as unknown as TxDeCompras;
const DEPENDENCIAS = {} as unknown as DependenciasDeCompras;

const contexto = (ahora: string): ContextoOperativo =>
  ({
    empresaId: "00000000-0000-4000-8000-0000000000e1",
    personaId: "00000000-0000-4000-8000-0000000000a1",
    ahora: new Date(ahora),
  }) as unknown as ContextoOperativo;

const gasto = (periodo: string | null, fecha = "2026-10-10"): GastoPedido =>
  ({
    factura: { fecha },
    rubros: [],
    periodo,
    imputaciones: [],
  }) as unknown as GastoPedido;

const correr = (periodo: string | null, fecha: string, ahora: string) =>
  registrarGastoEnTx(TX_QUE_NO_SE_TOCA, contexto(ahora), DEPENDENCIAS, {
    clave: "00000000-0000-4000-8000-0000000000c1",
    proveedorId: "00000000-0000-4000-8000-0000000000b1",
    gasto: gasto(periodo, fecha),
    huella: "h",
  });

describe("registrarGastoEnTx: la ventana del período", () => {
  const HOY = "2026-12-04T15:00:00Z";

  it("un período anterior al mes de la fecha o posterior al mes actual es PERIODO_INVALIDO sin tocar la transacción", async () => {
    for (const periodo of ["2026-09-01", "2020-01-01", "2027-01-01", "2031-12-01"]) {
      expect(await correr(periodo, "2026-10-10", HOY)).toEqual({
        ok: false,
        error: "PERIODO_INVALIDO",
      });
    }
  });

  it("del mes de la fecha al mes actual, y sin período, la ventana deja pasar (y recién ahí se toca la transacción)", async () => {
    for (const periodo of ["2026-10-01", "2026-11-01", "2026-12-01", null]) {
      await expect(correr(periodo, "2026-10-10", HOY)).rejects.toThrow("la transacción se tocó");
    }
  });

  it("el mes actual es el de Argentina (UTC-3): el 1/1 a las 01:00 UTC todavía es diciembre", async () => {
    await expect(correr("2026-12-01", "2026-12-10", "2027-01-01T01:00:00Z")).rejects.toThrow(
      "la transacción se tocó",
    );
    expect(await correr("2027-01-01", "2026-12-10", "2027-01-01T01:00:00Z")).toEqual({
      ok: false,
      error: "PERIODO_INVALIDO",
    });
    await expect(correr("2027-01-01", "2026-12-10", "2027-01-01T03:00:00Z")).rejects.toThrow(
      "la transacción se tocó",
    );
  });
});
