import { describe, expect, it } from "vitest";
import {
  claveDeLaAnulacionDelCargoDeComprobanteCargado,
  claveDelCargoDeComprobanteCargado,
  DETALLE_DE_LA_ANULACION_DEL_CARGO_DE_COMPROBANTE_CARGADO,
  ORIGEN_DEL_CARGO_DE_COMPROBANTE_CARGADO,
} from "./cargo-de-comprobante-cargado";
import { claveDelCargoDeFactura } from "./cargo-de-factura";

const COMPROBANTE = "0192f3a4-5b6c-7d8e-9f01-2345678900aa";

describe("el cargo de una factura cargada a mano", () => {
  it("las claves son las de siempre (cambiar un espacio reescribiría lo asentado) y no chocan entre sí", () => {
    expect(claveDelCargoDeComprobanteCargado(COMPROBANTE)).toBe(
      "1e3bb842-4f9b-508d-ac95-36b8c187dfd7",
    );
    expect(claveDeLaAnulacionDelCargoDeComprobanteCargado(COMPROBANTE)).toBe(
      "a8d2cfbe-58ca-5003-8e50-246a70c29a29",
    );
    expect(claveDelCargoDeFactura(COMPROBANTE)).not.toBe(
      claveDelCargoDeComprobanteCargado(COMPROBANTE),
    );
  });

  it("el origen es el que exige la base (0242) y el detalle de la anulación no cambia", () => {
    expect(ORIGEN_DEL_CARGO_DE_COMPROBANTE_CARGADO).toBe("ventas_cargadas.comprobante");
    expect(DETALLE_DE_LA_ANULACION_DEL_CARGO_DE_COMPROBANTE_CARGADO).toBe(
      "ANULACION-DE-COMPROBANTE-CARGADO",
    );
  });
});
