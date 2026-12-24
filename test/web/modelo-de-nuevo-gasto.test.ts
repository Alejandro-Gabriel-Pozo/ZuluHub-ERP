import { describe, expect, it } from "vitest";
import {
  GASTO_VACIO,
  SIN_SUCURSAL,
  armarElPedidoDelGasto,
  conRenglon,
  gastoParaCotizar,
  idSiguienteDeRenglon,
  renglonDeGastoNuevo,
  type GastoEscrito,
} from "../../apps/web/ui/plantillas/compras/gastos/modelo-de-nuevo-gasto";

const PROVEEDOR = "7b7b7b7b-1111-4222-8333-444444444444";
const RUBRO = "8a8a8a8a-1111-4222-8333-444444444444";
const CENTRO = "9c9c9c9c-1111-4222-8333-444444444444";
const NORTE = "9d9d9d9d-1111-4222-8333-444444444444";

const COMPLETO: GastoEscrito = {
  ...GASTO_VACIO,
  tipo: "FACTURA_A",
  puntoDeVenta: "5",
  numero: "123",
  fecha: "2026-10-15",
  totalSegunFactura: "12100.00",
  renglones: [{ id: 1, rubroId: RUBRO, neto: "10000.00", alicuota: "21" }],
  porcentajes: { [CENTRO]: "60", [NORTE]: "40" },
};

describe("el modelo de «Nuevo gasto»", () => {
  it("nace con un renglón vacío (alícuota 21) y sin porcentajes: nada para mandar ni para cotizar", () => {
    expect(GASTO_VACIO.renglones).toEqual([{ id: 1, rubroId: "", neto: "", alicuota: "21" }]);
    expect(GASTO_VACIO.porcentajes).toEqual({});
    expect(gastoParaCotizar(GASTO_VACIO)).toBeNull();
    expect(armarElPedidoDelGasto(PROVEEDOR, GASTO_VACIO, false)).toBeNull();
  });

  it("cada renglón se cotiza como una línea de cantidad 1 con el neto como precio; una A manda la alícuota y una B o C, ninguna; las percepciones sin importe no salen", () => {
    expect(gastoParaCotizar(COMPLETO)).toEqual({
      tipo: "FACTURA_A",
      lineas: [{ cantidadFacturada: "1", precioNeto: "10000.00", alicuota: "21" }],
      percepciones: [],
      totalSegunFactura: "12100.00",
      seReparte: true,
    });
    expect(
      gastoParaCotizar({
        ...COMPLETO,
        tipo: "FACTURA_C",
        percepciones: { importes: { PERCEPCION_IVA: "50.00" }, descripcion: "" },
      }),
    ).toEqual({
      tipo: "FACTURA_C",
      lineas: [{ cantidadFacturada: "1", precioNeto: "10000.00", alicuota: null }],
      percepciones: [{ tipo: "PERCEPCION_IVA", importe: "50.00" }],
      totalSegunFactura: "12100.00",
      seReparte: true,
    });
  });

  it("con dos o más porcentajes escritos la cotización avisa que se reparte; con uno o ninguno, no", () => {
    expect(gastoParaCotizar({ ...COMPLETO, porcentajes: { a: "60", b: "40" } })).toMatchObject({
      seReparte: true,
    });
    for (const porcentajes of [{ a: "100" }, { a: "100", b: "" }, {}]) {
      expect(gastoParaCotizar({ ...COMPLETO, porcentajes })).not.toHaveProperty("seReparte");
    }
  });

  it("no se cotiza mientras falte el tipo, el total o el neto de algún renglón", () => {
    expect(gastoParaCotizar({ ...COMPLETO, tipo: "" })).toBeNull();
    expect(gastoParaCotizar({ ...COMPLETO, totalSegunFactura: "" })).toBeNull();
    expect(gastoParaCotizar(conRenglon(COMPLETO, 1, { neto: "" }))).toBeNull();
    expect(gastoParaCotizar({ ...COMPLETO, renglones: [] })).toBeNull();
  });

  it("el pedido lleva la factura con un renglón por rubro y la imputación de las sucursales con porcentaje; las que quedaron en blanco no entran; «sin sucursal» es null", () => {
    const pedido = armarElPedidoDelGasto(
      PROVEEDOR,
      { ...COMPLETO, porcentajes: { [CENTRO]: "60", [NORTE]: "", [SIN_SUCURSAL]: "40" } },
      false,
    );
    expect(pedido).toEqual({
      proveedorId: PROVEEDOR,
      gasto: {
        tipo: "FACTURA_A",
        puntoDeVenta: "5",
        numero: "123",
        fecha: "2026-10-15",
        vencimientoDePago: null,
        periodo: null,
        renglones: [{ rubroId: RUBRO, neto: "10000.00", alicuota: "21" }],
        percepciones: [],
        totalSegunFactura: "12100.00",
        cuitDelProveedor: null,
        imputaciones: [
          { sucursalId: CENTRO, porcentaje: "60" },
          { sucursalId: null, porcentaje: "40" },
        ],
      },
    });
  });

  it("el período es una fecha y viaja como el mes AAAA-MM; sin período, null; el vencimiento y las percepciones, si están", () => {
    const pedido = armarElPedidoDelGasto(
      PROVEEDOR,
      {
        ...COMPLETO,
        periodo: "2026-09-17",
        vencimientoDePago: "2026-11-15",
        percepciones: { importes: { PERCEPCION_IVA: "50.00" }, descripcion: "" },
      },
      false,
    );
    expect(pedido?.gasto).toMatchObject({
      periodo: "2026-09",
      vencimientoDePago: "2026-11-15",
      percepciones: [{ tipo: "PERCEPCION_IVA", importe: "50.00" }],
    });
  });

  it("el CUIT solo viaja si el proveedor no tiene y entonces es obligatorio", () => {
    expect(armarElPedidoDelGasto(PROVEEDOR, COMPLETO, true)).toBeNull();
    expect(
      armarElPedidoDelGasto(PROVEEDOR, { ...COMPLETO, cuit: "20123456786" }, true)?.gasto,
    ).toMatchObject({ cuitDelProveedor: "20123456786" });
    expect(
      armarElPedidoDelGasto(PROVEEDOR, { ...COMPLETO, cuit: "20123456786" }, false)?.gasto,
    ).toMatchObject({ cuitDelProveedor: null });
  });

  it("falta algo: no hay pedido (punto de venta, número, fecha, rubro de un renglón o ningún porcentaje)", () => {
    for (const roto of [
      { ...COMPLETO, puntoDeVenta: "" },
      { ...COMPLETO, numero: "" },
      { ...COMPLETO, fecha: "" },
      conRenglon(COMPLETO, 1, { rubroId: "" }),
      { ...COMPLETO, porcentajes: {} },
      { ...COMPLETO, porcentajes: { [CENTRO]: "" } },
    ]) {
      expect(armarElPedidoDelGasto(PROVEEDOR, roto, false)).toBeNull();
    }
  });

  it("los renglones: el siguiente id es el mayor más uno, un renglón nuevo trae la alícuota inicial y cambiar uno no toca los demás", () => {
    const dos = {
      ...COMPLETO,
      renglones: [...COMPLETO.renglones, { ...renglonDeGastoNuevo(7), rubroId: "otro" }],
    };
    expect(idSiguienteDeRenglon(dos.renglones)).toBe(8);
    expect(idSiguienteDeRenglon([])).toBe(1);
    expect(renglonDeGastoNuevo(3)).toEqual({ id: 3, rubroId: "", neto: "", alicuota: "21" });
    const cambiado = conRenglon(dos, 7, { neto: "5" });
    expect(cambiado.renglones.map((r) => r.neto)).toEqual(["10000.00", "5"]);
    expect(cambiado.renglones[0]).toBe(dos.renglones[0]);
  });
});
