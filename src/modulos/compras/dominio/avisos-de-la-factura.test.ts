import { describe, expect, it } from "vitest";
import { avisosDeLaFactura, type LineaParaAvisar } from "./avisos-de-la-factura";

const linea = (cambio: Partial<LineaParaAvisar> = {}): LineaParaAvisar => ({
  renglon: 1,
  cantidadFacturada: "2",
  precioNeto: "100",
  alicuota: "21",
  ...cambio,
});
const recibido = (importe: string | null, cantidadEnStock = "2.0000") =>
  new Map([[1, { cantidadEnStock, importe }]]);

describe("avisos al cargar la factura", () => {
  it("compra cargada neta contra factura A: no avisa", () => {
    expect(avisosDeLaFactura([linea()], recibido("200.00"))).toEqual({
      masCantidad: false,
      otroPrecio: false,
    });
  });

  it("compra cargada con IVA incluido contra factura A: no avisa", () => {
    expect(avisosDeLaFactura([linea()], recibido("242.00")).otroPrecio).toBe(false);
  });

  it("compra sin precio: no avisa el precio", () => {
    expect(avisosDeLaFactura([linea({ precioNeto: "999" })], recibido(null)).otroPrecio).toBe(
      false,
    );
  });

  it("un precio que no es ni el neto ni el bruto avisa; un centavo de diferencia no", () => {
    expect(avisosDeLaFactura([linea()], recibido("220.00")).otroPrecio).toBe(true);
    for (const importe of ["199.99", "200.01", "241.99", "242.01"]) {
      expect(avisosDeLaFactura([linea()], recibido(importe)).otroPrecio, importe).toBe(false);
    }
    for (const importe of ["199.98", "200.02", "242.02"]) {
      expect(avisosDeLaFactura([linea()], recibido(importe)).otroPrecio, importe).toBe(true);
    }
  });

  it("factura B o C (sin alícuota): se compara el precio de la línea", () => {
    const sinAlicuota = linea({ alicuota: null });
    expect(avisosDeLaFactura([sinAlicuota], recibido("200.00")).otroPrecio).toBe(false);
    expect(avisosDeLaFactura([sinAlicuota], recibido("242.00")).otroPrecio).toBe(true);
  });

  it("el precio se compara sobre lo recibido, no sobre lo facturado, con los centavos redondeados una vez", () => {
    const l = linea({ cantidadFacturada: "3", precioNeto: "33.333333", alicuota: "0" });
    expect(avisosDeLaFactura([l], recibido("100.00", "3.0000"))).toEqual({
      masCantidad: false,
      otroPrecio: false,
    });
  });

  it("más cantidad que la recibida avisa, también sumando líneas del mismo renglón; igual o menos, no", () => {
    const dos = recibido("200.00");
    expect(avisosDeLaFactura([linea({ cantidadFacturada: "2.0001" })], dos).masCantidad).toBe(true);
    expect(avisosDeLaFactura([linea({ cantidadFacturada: "1" })], dos).masCantidad).toBe(false);
    expect(
      avisosDeLaFactura(
        [linea({ cantidadFacturada: "1.5" }), linea({ cantidadFacturada: "1" })],
        dos,
      ).masCantidad,
    ).toBe(true);
  });

  it("un renglón que no existe o un texto que no es número no avisan", () => {
    expect(avisosDeLaFactura([linea({ renglon: 9 })], recibido("1.00"))).toEqual({
      masCantidad: false,
      otroPrecio: false,
    });
    expect(
      avisosDeLaFactura([linea({ cantidadFacturada: "x", precioNeto: "x" })], recibido("1.00")),
    ).toEqual({ masCantidad: false, otroPrecio: false });
  });

  it("si lo recibido no se puede leer (importe o cantidad), no avisa ni rompe", () => {
    expect(avisosDeLaFactura([linea()], recibido("x"))).toEqual({
      masCantidad: false,
      otroPrecio: false,
    });
    expect(avisosDeLaFactura([linea()], recibido("200.00", "x"))).toEqual({
      masCantidad: false,
      otroPrecio: false,
    });
  });

  it("con una alícuota que no existe se compara solo contra el neto", () => {
    const rara = linea({ alicuota: "13" });
    expect(avisosDeLaFactura([rara], recibido("200.00")).otroPrecio).toBe(false);
    expect(avisosDeLaFactura([rara], recibido("226.00")).otroPrecio).toBe(true);
  });
});
