import { describe, expect, it } from "vitest";
import { texto } from "../capacidades/vocabulario/vocabulario";
import { importeDesdeTexto } from "../primitivas/dinero/importe";
import { ARS } from "../primitivas/dinero/moneda";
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
const ars100 = (monto: string) => importeDesdeTexto(ARS, monto);
const COBRO = {
  caja: "Mostrador 1",
  importe: ars100("0.30"),
  devuelto: null,
  cobro: {
    vigente: { medioTipo: "EFECTIVO", medioNombre: null, cuentaNombre: null },
    registradoEn: new Date("2026-11-10T02:30:00.000Z"),
    registradoPor: "p1",
    efecto: "VIGENTE",
    movimientoAnulado: false,
    correcciones: [],
  },
} as unknown as DatosDeLaCajaDelDia["cobros"][number];
const DATOS = {
  fechaDeNegocio: "2026-11-09",
  sucursal: "Casa central",
  conciliacion: { estadoDeLaJornada: "CERRADA", lineas: [LINEA] },
  movimientos: [MOVIMIENTO],
  cobros: [],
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

  it("cobros: un cobro sin venta sale con las columnas de ticket y factura vacías; con venta, ticket, total y factura", () => {
    const sinVenta = valores({ ...DATOS, cobros: [{ ...COBRO, venta: null }] }, 2);
    const base = [
      "2026-11-09",
      "Casa central",
      "Mostrador 1",
      "09/11/2026 23:30",
      texto({}, "caja.medios.tipo.efectivo"),
      null,
      "0.30",
      "ARS",
      texto({}, "exportacion_de_cuenta_corriente.no"),
      null,
      texto({}, "exportacion_de_cuenta_corriente.no"),
    ];
    expect(sinVenta).toEqual([
      ...base,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      "ana@ejemplo.com",
    ]);
    const factura = {
      tipo: "FACTURA_B",
      puntoDeVentaNumero: 4,
      numero: "123",
      estado: "AUTORIZADO",
      origen: "SISTEMA",
    };
    const conVenta = valores(
      {
        ...DATOS,
        cobros: [
          {
            ...COBRO,
            venta: {
              tickets: [
                { id: "t1", numero: 7, estado: "COBRADO", saldadoCon: [], total: ars100("0.10") },
                { id: "t2", numero: 9, estado: "COBRADO", saldadoCon: [], total: ars100("0.20") },
              ],
              facturas: [factura],
            },
          },
        ] as unknown as DatosDeLaCajaDelDia["cobros"],
      },
      2,
    );
    expect(conVenta).toEqual([
      ...base,
      "7 + 9",
      `${texto({}, "ventas.cobro.cobrado")} + ${texto({}, "ventas.cobro.cobrado")}`,
      "0.30",
      texto({}, "fiscal.pantalla.comprobante_sin_numero", {
        tipo: texto({}, "fiscal.pantalla.tipo_factura"),
        letra: "B",
      }),
      "00004",
      "00000123",
      texto({}, "fiscal.pantalla.estado_autorizado"),
      "ana@ejemplo.com",
    ]);
  });

  it("cobros: una venta a cuenta saldada dice con qué (nunca «Por cobrar»), la que debe sigue «Por cobrar» y lo devuelto va en su columna, no en «Anulado»", () => {
    const tickets = [
      { id: "t1", numero: 1, estado: "EMITIDO", saldadoCon: ["COBRADO"], total: ars100("1.00") },
      { id: "t2", numero: 2, estado: "EMITIDO", saldadoCon: [], total: ars100("1.00") },
    ];
    const fila = valores(
      {
        ...DATOS,
        cobros: [
          { ...COBRO, devuelto: ars100("0.30"), venta: { tickets, facturas: [] } },
        ] as unknown as DatosDeLaCajaDelDia["cobros"],
      },
      2,
    );
    expect(fila?.[8]).toBe(texto({}, "exportacion_de_cuenta_corriente.no"));
    expect(fila?.[9]).toBe("0.30");
    expect(fila?.[12]).toBe(
      `${texto({}, "ventas.cobro.cobrado")} + ${texto({}, "ventas.ticket.estado.por_cobrar")}`,
    );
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
