import { describe, expect, it } from "vitest";
import { entradaDeCobrarLaVenta } from "./entradas-de-cobrar";
import { leerElPedidoDeAgregarAlPedido } from "./entradas-de-cuenta-de-mesa";

/**
 * 0165 (brief PR-FIS servicios con período, §3.1): el período de servicio y el encuadre de un renglón los fija SOLO quien reserva, por el contrato público
 * de Ventas (`agregarLineaConPeriodoEnTx`). Ninguna entrada de la web los tiene: la que arma un esquema estricto rechaza el pedido entero y la que lee
 * con lista de permitidos los descarta. Previene: que el navegador fije un período o un encuadre (y con él cambie cómo se factura un renglón).
 */
const ID = "11111111-1111-4111-8111-111111111111";
const OTRO = "22222222-2222-4222-8222-222222222222";
const CON_PERIODO = {
  periodo: { desde: "2026-12-10", hasta: "2026-12-13" },
  encuadre: "HOSPEDAJE",
  periodoDeServicio: { desde: "2026-12-10", hasta: "2026-12-13" },
  periodo_desde: "2026-12-10",
};

describe("la web no puede fijar período ni encuadre", () => {
  it("cobrar la venta (esquema estricto): una línea con período o encuadre rechaza el pedido entero, sin ellos pasa", () => {
    const linea = { lineaId: ID, productoId: OTRO, opcionIds: [], cantidad: "1" };
    const pedido = (l: Record<string, unknown>) => ({
      claveIdempotencia: "clave-de-la-pantalla-0001",
      cuentaId: ID,
      ejemplarId: OTRO,
      lineas: [l],
      totalEsperado: { moneda: "ARS", monto: "1000.00" },
      cajaId: ID,
      cobros: [],
    });
    expect(entradaDeCobrarLaVenta(pedido(linea)).ok).toBe(true);
    for (const campo of Object.keys(CON_PERIODO)) {
      expect(
        entradaDeCobrarLaVenta(
          pedido({ ...linea, [campo]: CON_PERIODO[campo as keyof typeof CON_PERIODO] }),
        ).ok,
        `la línea con «${campo}» tenía que rechazarse`,
      ).toBe(false);
    }
    expect(entradaDeCobrarLaVenta(pedido({ ...linea, ...CON_PERIODO })).ok).toBe(false);
  });

  it("agregar al pedido de la mesa (lista de permitidos): período y encuadre se descartan", () => {
    const base = { cuentaId: ID, lineaId: OTRO, productoId: ID, opcionIds: [], cantidad: "1" };
    const leido = leerElPedidoDeAgregarAlPedido({ ...base, ...CON_PERIODO });
    expect(leido).toEqual({ ok: true, valor: base });
    if (leido.ok) {
      for (const campo of Object.keys(CON_PERIODO)) {
        expect(Object.keys(leido.valor)).not.toContain(campo);
      }
    }
  });
});
