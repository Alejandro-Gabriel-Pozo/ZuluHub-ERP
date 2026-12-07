import { describe, expect, it } from "vitest";
import { cotizarFacturaDentro } from "./lectura-para-comprar";

/**
 * La cotización de la factura suma el estado de la diferencia con el total del papel (COM-02b): el MISMO resultado que `evaluarDiferenciaDelTotal` (el tope al guardar), para que la pantalla pida el motivo solo cuando el servidor lo va a exigir.
 * Previene: una pantalla que pida el motivo con otro tope que el del servidor. `totalCoincide` no cambia (compatibilidad).
 */
const linea = (alicuota: string | null, precioNeto = "1.00") => ({
  cantidadFacturada: "1000",
  precioNeto,
  alicuota,
});

const cotizar = (
  tipo: string,
  lineas: ReturnType<typeof linea>[],
  totalSegunFactura: string,
): ReturnType<typeof cotizarFacturaDentro> =>
  cotizarFacturaDentro({ tipo, lineas, percepciones: [], totalSegunFactura });

describe("cotizarFacturaDentro: diferenciaDelTotal", () => {
  it.each([
    // [descripción, tipo, líneas, total del papel, estado, diferencia, tope, totalCoincide]
    ["igual", "FACTURA_A", [linea("21")], "1210.00", "IGUAL", "0.00", "1.00", true],
    [
      "un centavo (tolerancia de ARCA)",
      "FACTURA_A",
      [linea("21")],
      "1210.01",
      "IGUAL",
      "0.01",
      "1.00",
      true,
    ],
    [
      "dos centavos (redondeo)",
      "FACTURA_A",
      [linea("21")],
      "1210.02",
      "REDONDEO",
      "0.02",
      "1.00",
      false,
    ],
    [
      "justo en el tope ($ 1,00)",
      "FACTURA_A",
      [linea("21")],
      "1211.00",
      "REDONDEO",
      "1.00",
      "1.00",
      false,
    ],
    [
      "un centavo arriba del tope",
      "FACTURA_A",
      [linea("21")],
      "1211.01",
      "FUERA_DEL_TOPE",
      "1.01",
      "1.00",
      false,
    ],
    [
      "el papel dice menos (valor absoluto)",
      "FACTURA_A",
      [linea("21")],
      "1208.99",
      "FUERA_DEL_TOPE",
      "1.01",
      "1.00",
      false,
    ],
    [
      "dos alícuotas: tope $ 2,00, justo",
      "FACTURA_A",
      [linea("21"), linea("10.5")],
      "2317.00",
      "REDONDEO",
      "2.00",
      "2.00",
      false,
    ],
    [
      "dos alícuotas: un centavo arriba",
      "FACTURA_A",
      [linea("21"), linea("10.5")],
      "2317.01",
      "FUERA_DEL_TOPE",
      "2.01",
      "2.00",
      false,
    ],
    [
      "dos líneas con la misma alícuota cuentan una",
      "FACTURA_A",
      [linea("21"), linea("21")],
      "2421.01",
      "FUERA_DEL_TOPE",
      "1.01",
      "1.00",
      false,
    ],
    [
      "una C no discrimina: una sola alícuota",
      "FACTURA_C",
      [linea(null)],
      "1001.00",
      "REDONDEO",
      "1.00",
      "1.00",
      false,
    ],
    [
      "una B: un centavo arriba del tope",
      "FACTURA_B",
      [linea(null)],
      "1001.01",
      "FUERA_DEL_TOPE",
      "1.01",
      "1.00",
      false,
    ],
  ] as const)("%s", (_d, tipo, lineas, papel, estado, diferencia, tope, coincide) => {
    const r = cotizar(tipo, [...lineas], papel);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.valor.diferenciaDelTotal).toEqual({ estado, diferencia, tope });
    expect(r.valor.totalCoincide).toBe(coincide);
  });
});
