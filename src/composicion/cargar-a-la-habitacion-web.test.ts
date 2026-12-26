import { describe, expect, it, vi } from "vitest";
import type { ContextoOperativo } from "../contexto/contexto";
import { err, ok } from "../primitivas/resultado/resultado";
import {
  cerrarLaMesaALaHabitacion,
  venderLaVentaALaHabitacion,
  type DependenciasDeCargarLaMesa,
} from "./cargar-a-la-habitacion-web";

/**
 * La frontera web de «Cargar a la habitación». Previene: un pedido con campos de más (una sucursal o un cliente mandados desde el navegador), una venta sin sucursal de trabajo y que los
 * dos rechazos con texto del dueño salgan como el genérico (o que otro error salga crudo).
 */
const CONTEXTO = {} as ContextoOperativo;
const UUID = "0190a0a0-0000-7000-8000-000000000001";
const PEDIDO = {
  claveIdempotencia: "clave-de-la-pantalla-1",
  cuentaId: UUID,
  ejemplarId: UUID,
  estadiaId: UUID,
  totalEsperado: { moneda: "ARS", monto: "1000.00" },
};
const respuesta = {
  referencia: () => "PD-TEST",
  registrar: vi.fn(),
} as unknown as DependenciasDeCargarLaMesa["respuesta"];

function mesa(resultado: unknown) {
  const cerrar = vi.fn(() => Promise.resolve(resultado as never));
  return {
    cerrar,
    d: {
      casosDeUso: () => ({ cerrarMesaALaHabitacion: cerrar }),
      respuesta,
    } as unknown as DependenciasDeCargarLaMesa,
  };
}
const codigo = (r: { ok: boolean; error?: { codigo?: string } }) => r.error?.codigo;

describe("cargar a la habitación: frontera web", () => {
  it("la sucursal la pone el servidor y el pedido no admite campos de más ni faltar la sucursal", async () => {
    const { cerrar, d } = mesa(ok({}));
    for (const [sucursal, pedido] of [
      ["", PEDIDO],
      [UUID, { ...PEDIDO, sucursalId: UUID }],
      [UUID, { ...PEDIDO, clienteId: UUID }],
    ] as const) {
      expect(codigo(await cerrarLaMesaALaHabitacion(d, CONTEXTO, sucursal, pedido))).toBe(
        "CAJA_ACCION_NO_PERMITIDA",
      );
    }
    expect(cerrar).not.toHaveBeenCalled();
  });

  it("la habitación que no permite y el huésped que salió tienen su texto; lo demás, el genérico", async () => {
    for (const [error, esperado] of [
      ["ESTADIA_SIN_CONSUMOS", "VENTAS_HABITACION_SIN_CONSUMOS"],
      ["ESTADIA_NO_EN_CASA", "VENTAS_HABITACION_YA_SALIO"],
      ["ESTADIA_NO_ENCONTRADA", "CAJA_ACCION_NO_PERMITIDA"],
      ["TOTAL_CAMBIO", "CAJA_ACCION_NO_PERMITIDA"],
    ] as const) {
      const { d } = mesa(err(error));
      expect(codigo(await cerrarLaMesaALaHabitacion(d, CONTEXTO, UUID, PEDIDO))).toBe(esperado);
    }
  });

  it("el mostrador manda las líneas y la sucursal de trabajo", async () => {
    const vender = vi.fn(() => Promise.resolve(err("ESTADIA_SIN_CONSUMOS") as never));
    const r = await venderLaVentaALaHabitacion(
      { casosDeUso: () => ({ venderALaHabitacion: vender }), respuesta },
      CONTEXTO,
      UUID,
      { ...PEDIDO, lineas: [] },
    );
    expect(codigo(r)).toBe("VENTAS_HABITACION_SIN_CONSUMOS");
    expect(vender).toHaveBeenCalledWith(
      CONTEXTO,
      expect.objectContaining({ sucursalId: UUID, estadiaId: UUID, lineas: [] }),
    );
  });
});
