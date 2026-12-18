import { describe, expect, it } from "vitest";
import { claseDe } from "../../saldos_de_partes/dominio/clases";
import {
  CLASE_DEL_CARGO_DE_FACTURA,
  ORIGEN_DEL_CARGO_DE_FACTURA,
  claveDelCargoDeFactura,
} from "./cargo-de-factura";
import { claveDelCargoDeVenta } from "./cargo-de-venta";

const FACTURA = "0192f3a4-5b6c-7d8e-9f01-2345678900aa";

describe("el cargo de una factura", () => {
  it("la clave es determinista: la misma factura da la misma clave y otra factura, otra", () => {
    expect(claveDelCargoDeFactura(FACTURA)).toBe(claveDelCargoDeFactura(FACTURA));
    expect(claveDelCargoDeFactura(FACTURA)).not.toBe(
      claveDelCargoDeFactura("0192f3a4-5b6c-7d8e-9f01-2345678900ab"),
    );
  });

  it("no choca con la clave del cargo de un ticket aunque el id sea el mismo (espacios de nombres distintos)", () => {
    expect(claveDelCargoDeFactura(FACTURA)).not.toBe(claveDelCargoDeVenta(FACTURA));
  });

  it("la clave es un uuid y es la de siempre (cambiar el espacio reescribiría lo asentado)", () => {
    expect(claveDelCargoDeFactura(FACTURA)).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
    expect(claveDelCargoDeFactura(FACTURA)).toBe("22ded7e6-b799-56a1-a4e6-3c75a6b561cc");
  });

  it("el origen y la clase son los de la base (0207) y la clase es un cargo que suma y admite vencimiento", () => {
    expect(ORIGEN_DEL_CARGO_DE_FACTURA).toBe("fiscal.comprobante");
    expect(ORIGEN_DEL_CARGO_DE_FACTURA).toMatch(/^[a-z_]+\.[a-z_]+$/);
    expect(claseDe("A_COBRAR", CLASE_DEL_CARGO_DE_FACTURA)).toEqual({
      sentido: "A_COBRAR",
      clase: "CARGO_DE_FACTURA_A_CUENTA",
      signo: "+",
      exigeDetalle: false,
      admiteVencimiento: true,
    });
  });
});
