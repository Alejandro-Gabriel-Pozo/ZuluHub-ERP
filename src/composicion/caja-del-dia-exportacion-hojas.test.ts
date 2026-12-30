import { describe, expect, it } from "vitest";
import { texto } from "../capacidades/vocabulario/vocabulario";
import { hojasDeLaCajaDelDia, type DatosDeLaCajaDelDia } from "./caja-del-dia-exportacion-hojas";

/** Las hojas de la caja del día: columnas, celdas vacías donde no hay dato (nunca cero), importes como los entrega caja y rótulos aprobados. */
const ars = (monto: string) => ({ moneda: "ARS", monto });
const LINEA = {
  medioDePagoId: "m1",
  medioTipo: "EFECTIVO",
  medioNombre: null,
  cuentaDeCobroId: null,
  cuentaNombre: null,
  registrado: ars("1000.30"),
  cobrado: ars("900.00"),
  devuelto: ars("0.00"),
  correcciones: ars("-10.10"),
  declarado: null,
  estadoDeConteo: "SIN_DATO",
  conformePor: null,
  conformeEn: null,
  diferencia: null,
  explicacion: null,
};
const MOVIMIENTO = {
  nombre: "SALIDA_DE_DINERO",
  motivo: "=Retiro",
  medioTipo: "EFECTIVO",
  medioNombre: null,
  cuentaNombre: null,
  importe: ars("-150.00"),
  anulado: false,
  registradoEn: "2026-11-10T02:30:00.000Z",
  registradoPor: "p1",
};
const DATOS = {
  fechaDeNegocio: "2026-11-09",
  sucursal: "Casa central",
  conciliacion: { estadoDeLaJornada: "CERRADA", lineas: [LINEA] },
  movimientos: [MOVIMIENTO],
  correos: new Map([["p1", "ana@ejemplo.com"]]),
} as unknown as DatosDeLaCajaDelDia;

const valores = (datos: DatosDeLaCajaDelDia, hoja: number) =>
  hojasDeLaCajaDelDia(datos)[hoja]?.filas[0]?.map((c) => (c === null ? null : c.valor));

describe("las hojas de la caja del día", () => {
  it("cada fila tiene una celda por encabezado", () => {
    for (const hoja of hojasDeLaCajaDelDia(DATOS)) {
      expect(hoja.filas.every((f) => f.length === hoja.encabezados.length)).toBe(true);
    }
  });

  it("resumen: los importes de caja tal cual; sin conteo, declarado y diferencia vacíos y no en cero", () => {
    expect(valores(DATOS, 0)).toEqual([
      "2026-11-09",
      "Casa central",
      texto({}, "caja.estado.cerrada"),
      texto({}, "caja.medios.tipo.efectivo"),
      null,
      "1000.30",
      "900.00",
      "0.00",
      "-10.10",
      null,
      null,
      texto({}, "caja.sin_declarar"),
      "ARS",
    ]);
  });

  it("movimientos: la hora de Argentina, el nombre aprobado, el importe con signo y quién", () => {
    expect(valores(DATOS, 1)).toEqual([
      "2026-11-09",
      "Casa central",
      "09/11/2026 23:30",
      texto({}, "caja.salida.titulo"),
      "=Retiro",
      texto({}, "caja.medios.tipo.efectivo"),
      null,
      "-150.00",
      "ARS",
      texto({}, "exportacion_de_cuenta_corriente.no"),
      "ana@ejemplo.com",
    ]);
  });

  it("otra moneda es un defecto: no sale un archivo con importes mezclados", () => {
    const otra = {
      ...DATOS,
      conciliacion: {
        ...DATOS.conciliacion,
        lineas: [{ ...LINEA, registrado: { moneda: "USD", monto: "1.00" } }],
      },
    } as unknown as DatosDeLaCajaDelDia;
    expect(() => hojasDeLaCajaDelDia(otra)).toThrow(RangeError);
  });
});
