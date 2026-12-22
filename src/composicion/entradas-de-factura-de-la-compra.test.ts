import { describe, expect, it } from "vitest";
import { entradaDeCargarLaFactura } from "./entradas-de-factura-de-la-compra";

const ID = "11111111-1111-4111-8111-111111111111";
const factura = {
  tipo: "FACTURA_A",
  puntoDeVenta: 5,
  numero: 12,
  fecha: "2026-10-10",
  totalSegunFactura: "121.00",
  lineas: [{ renglon: 1, cantidadFacturada: "1", precioNeto: "100", alicuota: "21" }],
};

describe("entradaDeCargarLaFactura (lista de permitidos)", () => {
  it("toma la clave, la compra y la factura", () => {
    const r = entradaDeCargarLaFactura({ clave: ID, recepcionId: ID, factura });
    expect(r.ok && r.valor.recepcionId).toBe(ID);
  });

  it("rechaza un campo de más (empresa, proveedor, sucursal), un importe como número y un id que no es un UUID", () => {
    for (const extra of [{ empresaId: ID }, { proveedorId: ID }, { sucursalId: ID }]) {
      expect(entradaDeCargarLaFactura({ clave: ID, recepcionId: ID, factura, ...extra }).ok).toBe(
        false,
      );
    }
    expect(
      entradaDeCargarLaFactura({
        clave: ID,
        recepcionId: ID,
        factura: { ...factura, totalSegunFactura: 121 },
      }).ok,
    ).toBe(false);
    expect(entradaDeCargarLaFactura({ clave: ID, recepcionId: "1", factura }).ok).toBe(false);
  });
});
