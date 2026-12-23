import { describe, expect, it } from "vitest";
import {
  entradaDeAnulacionDeIngreso,
  entradaDeDevolucionDeIngreso,
  entradaDeIngresoDeDinero,
} from "./entradas-de-sesion-de-caja";

/** La frontera de «Ingreso de dinero»: de lo que manda el navegador a lo que recibe el caso de uso. Previene: que la moneda, la empresa o la confirmación del control se tomen mal del pedido. */
const ID = "5e1f6a1e-2c3d-4e5f-8a7b-9c0d1e2f3a4b";
const CLAVE = "11111111-1111-4111-8111-111111111111";
const pedido = {
  claveDeIdempotencia: CLAVE,
  cajaId: ID,
  medioDePagoId: ID,
  cuentaDeCobroId: null,
  importe: "250.50",
  concepto: "Seña",
  quienPago: "Persona de ejemplo",
  confirmaSinIdentificar: false,
};
const leido = (extra: Record<string, unknown> = {}) => {
  const r = entradaDeIngresoDeDinero({ ...pedido, ...extra });
  if (!r.ok) throw new Error("se esperaba un pedido válido");
  return r.valor;
};

describe("entrada del ingreso de dinero", () => {
  it("un cobro en pesos, con concepto y nombre; sin confirmación no viaja ninguna", () => {
    expect(leido()).toEqual({
      claveDeIdempotencia: CLAVE,
      cajaId: ID,
      concepto: "Seña",
      tercero: { nombre: "Persona de ejemplo" },
      cobros: [
        {
          medioDePagoId: ID,
          cuentaDeCobroId: null,
          importe: { moneda: "ARS", monto: "250.50" },
        },
      ],
      confirmaciones: undefined,
    });
  });

  it("vacíos o en blanco: sin concepto y sin tercero; la confirmación es solo la del control del ingreso", () => {
    const v = leido({ concepto: "  ", quienPago: "", confirmaSinIdentificar: true });
    expect(v.concepto).toBeUndefined();
    expect(v.tercero).toBeNull();
    expect(v.confirmaciones).toEqual(["caja.ingreso_sin_identificar"]);
    expect(leido({ cuentaDeCobroId: ID }).cobros[0]?.cuentaDeCobroId).toBe(ID);
  });

  it("no toma la sucursal ni la empresa del pedido", () => {
    expect(Object.keys(leido({ sucursalId: ID, empresaId: ID })).sort()).toEqual([
      "cajaId",
      "claveDeIdempotencia",
      "cobros",
      "concepto",
      "confirmaciones",
      "tercero",
    ]);
  });

  it("se rechaza lo que no tiene la forma: importe con signo o con coma, confirmación que no es sí o no, sin clave o sin caja", () => {
    for (const extra of [
      { importe: "-5" },
      { importe: "1,5" },
      { importe: "" },
      { confirmaSinIdentificar: "si" },
      { claveDeIdempotencia: undefined },
      { cajaId: null },
      { medioDePagoId: undefined },
    ]) {
      expect(entradaDeIngresoDeDinero({ ...pedido, ...extra }).ok, JSON.stringify(extra)).toBe(
        false,
      );
    }
  });

  it("la anulación lleva clave, ingreso y motivo", () => {
    const anulacion = {
      claveDeIdempotencia: CLAVE,
      movimientoDeDineroId: ID,
      motivo: "Error de carga",
    };
    expect(entradaDeAnulacionDeIngreso({ ...anulacion, sucursalId: ID })).toEqual({
      ok: true,
      valor: anulacion,
    });
    expect(entradaDeAnulacionDeIngreso({ ...anulacion, motivo: undefined }).ok).toBe(false);
  });
});

describe("entrada de devolver un ingreso", () => {
  const devolucion = {
    claveDeIdempotencia: CLAVE,
    cajaId: ID,
    ingresoId: ID,
    medioDePagoId: ID,
    cuentaDeCobroId: null,
    importe: "200.00",
    motivo: "Canceló",
  };

  it("el importe sale en pesos y no se toman la empresa ni la sucursal del pedido", () => {
    const r = entradaDeDevolucionDeIngreso({ ...devolucion, empresaId: ID, sucursalId: ID });
    expect(r.ok && r.valor).toEqual({
      ...devolucion,
      importe: { moneda: "ARS", monto: "200.00" },
    });
  });

  it("sin clave, sin ingreso o con el importe como número, no entra", () => {
    for (const malo of [
      { claveDeIdempotencia: "x" },
      { ingresoId: undefined },
      { importe: 200 },
      { importe: "-1.00" },
      { cuentaDeCobroId: "x" },
    ]) {
      expect(entradaDeDevolucionDeIngreso({ ...devolucion, ...malo }).ok).toBe(false);
    }
  });
});
