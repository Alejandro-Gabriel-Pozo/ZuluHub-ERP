import { describe, expect, it } from "vitest";
import {
  letraDeUnaFacturaCorregible,
  sePuedeCorregir,
  valoresParaCorregir,
  type DetalleParaCorregir,
} from "../../apps/web/ui/plantillas/ventas-cargadas/modelo-de-corregir-comprobante";

/**
 * Lo que precarga «Corregir» (CVC-3d-2b): solo una factura A, B o C que no está anulada y cuyos renglones se pueden volver a escribir; el importe de cada renglón es el neto (A y C) o el neto más su IVA (B, que se escribe con IVA
 * incluido). Previene: precargar un importe distinto del que se cargó, u ofrecer corregir una nota, un tique o un comprobante anulado.
 */
const detalle = (parcial: Partial<DetalleParaCorregir> = {}): DetalleParaCorregir => ({
  estado: "REGISTRADO",
  tipo: "FACTURA_A",
  puntoId: "p1",
  numero: 434,
  fecha: "2026-12-10",
  receptorDocumento: "20123456786",
  receptorNombre: "Distribuidora Sur",
  clienteId: null,
  clienteNombre: null,
  aCuenta: false,
  cae: "74123456789012",
  lineas: [
    { conceptoId: "c1", alicuota: "21", neto: "1000.00", iva: "210.00" },
    { conceptoId: "c2", alicuota: "10.5", neto: "500.50", iva: "52.55" },
  ],
  ...parcial,
});

describe("valoresParaCorregir", () => {
  it("una factura A precarga el neto de cada renglón y todo lo escrito", () => {
    expect(valoresParaCorregir(detalle())).toEqual({
      puntoId: "p1",
      letra: "A",
      fecha: "2026-12-10",
      numero: "434",
      renglones: [
        { clave: 0, conceptoId: "c1", alicuota: "21", importe: "1000.00" },
        { clave: 1, conceptoId: "c2", alicuota: "10.5", importe: "500.50" },
      ],
      documento: "20123456786",
      nombre: "Distribuidora Sur",
      cae: "74123456789012",
      cliente: null,
      aCuenta: false,
    });
  });

  it("una factura B precarga el importe con IVA (neto más IVA); la C, el neto", () => {
    expect(
      valoresParaCorregir(detalle({ tipo: "FACTURA_B" }))?.renglones.map((r) => r.importe),
    ).toEqual(["1210.00", "553.05"]);
    expect(
      valoresParaCorregir(
        detalle({
          tipo: "FACTURA_C",
          lineas: [{ conceptoId: "c1", alicuota: "0", neto: "300.00", iva: "0.00" }],
        }),
      )?.renglones.map((r) => r.importe),
    ).toEqual(["300.00"]);
  });

  it("lo que el papel no tenía queda vacío", () => {
    const v = valoresParaCorregir(
      detalle({ receptorDocumento: null, receptorNombre: null, cae: null }),
    );
    expect([v?.documento, v?.nombre, v?.cae]).toEqual(["", "", ""]);
  });

  it("no se corrige un anulado, una nota, un tique ni una factura T", () => {
    for (const parcial of [
      { estado: "ANULADO" },
      { tipo: "NOTA_CREDITO_A" },
      { tipo: "NOTA_DEBITO_B" },
      { tipo: "TIQUE_FACTURA_A" },
      { tipo: "FACTURA_T" },
    ]) {
      expect(valoresParaCorregir(detalle(parcial))).toBeNull();
      expect(sePuedeCorregir(detalle(parcial))).toBe(false);
    }
    expect(sePuedeCorregir(detalle())).toBe(true);
  });

  it("si un renglón no se puede volver a escribir (alícuota fuera de las ofrecidas, neto ilegible, sin renglones) no se ofrece", () => {
    expect(
      valoresParaCorregir(
        detalle({ lineas: [{ conceptoId: "c1", alicuota: "EXENTO", neto: "10.00", iva: "0.00" }] }),
      ),
    ).toBeNull();
    expect(
      valoresParaCorregir(
        detalle({ lineas: [{ conceptoId: "c1", alicuota: "21", neto: "x", iva: "0.00" }] }),
      ),
    ).toBeNull();
    expect(valoresParaCorregir(detalle({ lineas: [] }))).toBeNull();
  });

  it("la letra solo sale de una factura A, B o C", () => {
    expect(letraDeUnaFacturaCorregible("FACTURA_B")).toBe("B");
    expect(letraDeUnaFacturaCorregible("FACTURA_T")).toBeNull();
    expect(letraDeUnaFacturaCorregible("NOTA_CREDITO_A")).toBeNull();
  });
});
