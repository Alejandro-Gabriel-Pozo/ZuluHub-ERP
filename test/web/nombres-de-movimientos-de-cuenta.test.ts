import { describe, expect, it } from "vitest";
import {
  SIN_DATO,
  armarLaFichaDeLaCuenta,
  type FichaDeCuentaParaLaPantalla,
} from "../../apps/web/ui/plantillas/cuenta-corriente/modelo-de-cuenta-corriente";
import { textosDeCuentaCorriente } from "../../apps/web/ui/plantillas/cuenta-corriente/textos-de-cuenta-corriente";

/** Lo que se lee en «Movimiento» para una factura a cuenta, una nota de crédito y su anulación. Previene: que salgan «—» (el saldo estaba bien; faltaba el nombre). */
const pesos = (monto: string) => ({ moneda: "ARS", monto });
type Movimiento = FichaDeCuentaParaLaPantalla["movimientos"][number];
const movimiento = (tipo: Movimiento["tipo"]): Movimiento => ({
  fecha: "2026-12-01",
  tipo,
  vence: null,
  vencida: false,
  importe: pesos("100.00"),
  ticketId: null,
  ticket: null,
  medioDePago: null,
  mediosDePago: [],
  cobroACuenta: false,
  ingresoId: null,
});
const ficha: FichaDeCuentaParaLaPantalla = {
  parteId: "p",
  nombre: "Cliente de ejemplo",
  cuit: null,
  estado: "HABILITADA",
  motivoDeSuspension: null,
  plazoDias: 30,
  limite: pesos("1000.00"),
  saldo: pesos("100.00"),
  disponible: pesos("900.00"),
  movimientos: [
    movimiento("FACTURA_A_CUENTA"),
    movimiento("NOTA_DE_CREDITO"),
    movimiento("COMPENSACION"),
    movimiento("COMPROBANTE_ANULADO"),
    movimiento("OTRO"),
  ],
};

describe("nombres de los movimientos de la cuenta del cliente", () => {
  it("factura, nota de crédito, compensación y anulación con los textos aprobados; lo demás sigue en «—»", () => {
    const armada = armarLaFichaDeLaCuenta(ficha, textosDeCuentaCorriente());
    expect(armada.movimientos.map((m) => m.movimiento)).toEqual([
      "Factura",
      "Nota de crédito",
      "Compensación",
      "Anulación",
      SIN_DATO,
    ]);
    expect(armada.movimientos.map((m) => m.anular)).toEqual([null, null, null, null, null]);
  });
});
