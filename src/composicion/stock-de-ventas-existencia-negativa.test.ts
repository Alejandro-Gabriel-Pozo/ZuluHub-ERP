import { beforeEach, describe, expect, it, vi } from "vitest";
import { CATALOGO_DE_MODULOS } from "../capacidades/modulos/catalogo";
import { PERMISOS_DE_EMPRESA } from "../capacidades/permisos/empresa";
import type { ContextoOperativo } from "../contexto/contexto";
import { err, ok } from "../primitivas/resultado/resultado";

/**
 * DEC-STK-011: el puente de ventas con stock manda la confirmación de existencia negativa a stock solo cuando la persona la dio, y devuelve el rechazo por existencia negativa sin
 * confirmar con el tipo propio de ventas (`EXISTENCIA_NEGATIVA_SIN_CONFIRMAR`, con el detalle) sin tocar ningún otro error de stock. Con el puerto de stock simulado: la base real la cubre
 * `test/integracion/ventas-stock.test.ts`.
 */
const salidaPorVenta = vi.fn();
vi.mock("../modulos/stock/publico", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  crearPuertosDeStock: () => ({
    consumoDeStock: { registrarSalidaPorVentaEnTx: salidaPorVenta },
  }),
}));

const { crearStockDeVentas } = await import("./stock-de-ventas");
const stock = crearStockDeVentas({ catalogo: CATALOGO_DE_MODULOS, permisos: PERMISOS_DE_EMPRESA });
const contexto = {} as ContextoOperativo;
const tx = { movimientosDeStock: {}, niveles: {}, depositos: {} };
const entrada = {
  origen: { tipo: "EJEMPLAR_DE_TICKET", id: "e1" },
  accion: "cuentas.cerrar",
  depositoId: "d1",
  hechoEn: new Date("2026-12-05T15:00:00Z"),
  fechaDeNegocio: "2026-12-05",
  renglones: [],
} as never;

describe("registrarSalidaEnTx: la confirmación de existencia negativa", () => {
  beforeEach(() => {
    salidaPorVenta.mockReset();
    salidaPorVenta.mockResolvedValue(ok({ movimientoId: "m1", yaExistia: false }));
  });

  it("sin confirmación no manda ninguna (falso o ausente): el servidor nunca confirma solo", async () => {
    await stock.registrarSalidaEnTx(tx, contexto, entrada);
    await stock.registrarSalidaEnTx(tx, contexto, {
      ...(entrada as object),
      confirmoExistenciaNegativa: false,
    } as never);
    for (const [, , pedido] of salidaPorVenta.mock.calls as unknown[][]) {
      expect(pedido).not.toHaveProperty("confirmaciones");
      expect(pedido).not.toHaveProperty("confirmoExistenciaNegativa");
    }
    expect(salidaPorVenta).toHaveBeenCalledTimes(2);
  });

  it("con la confirmación de la persona manda la de stock (`stock.existencia_negativa`) y devuelve lo hecho", async () => {
    const r = await stock.registrarSalidaEnTx(tx, contexto, {
      ...(entrada as object),
      confirmoExistenciaNegativa: true,
    } as never);
    expect(r).toEqual({ ok: true, valor: { movimientoId: "m1", yaExistia: false } });
    expect(salidaPorVenta.mock.calls[0]?.[2]).toMatchObject({
      confirmaciones: ["stock.existencia_negativa"],
      depositoId: "d1",
    });
  });

  it("el rechazo por existencia negativa sin confirmar sale con el tipo de ventas y el detalle; cualquier otro error de stock pasa igual", async () => {
    const detalle = [{ productoId: "p1", depositoId: "d1", existenciaResultante: "-1.0000" }];
    salidaPorVenta.mockResolvedValueOnce(
      err({
        error: "CONTROL_REQUIERE_CONFIRMACION",
        control: "stock.existencia_negativa",
        detalle,
      }),
    );
    expect(await stock.registrarSalidaEnTx(tx, contexto, entrada)).toEqual({
      ok: false,
      error: { error: "EXISTENCIA_NEGATIVA_SIN_CONFIRMAR", detalle },
    });
    salidaPorVenta.mockResolvedValueOnce(err({ error: "CONTROL_REQUIERE_CONFIRMACION" }));
    expect(await stock.registrarSalidaEnTx(tx, contexto, entrada)).toEqual({
      ok: false,
      error: { error: "EXISTENCIA_NEGATIVA_SIN_CONFIRMAR", detalle: [] },
    });
    salidaPorVenta.mockResolvedValueOnce(err("DEPOSITO_NO_ENCONTRADO"));
    expect(await stock.registrarSalidaEnTx(tx, contexto, entrada)).toEqual({
      ok: false,
      error: "DEPOSITO_NO_ENCONTRADO",
    });
    const otro = { error: "UNIDAD_NO_VALIDA", renglon: 1 };
    salidaPorVenta.mockResolvedValueOnce(err(otro));
    expect(await stock.registrarSalidaEnTx(tx, contexto, entrada)).toEqual({
      ok: false,
      error: otro,
    });
  });
});
