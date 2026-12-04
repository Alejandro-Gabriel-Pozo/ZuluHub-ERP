import { describe, expect, it } from "vitest";
import { MEDIOS_DE_PAGO, TIPOS_DE_RETENCION } from "../modulos/compras/publico";
import {
  entradaDeAnticipo,
  entradaDeAnularPagoACuenta,
  entradaDeAnularRetencion,
  entradaDePagoACuenta,
  entradaDeProveedorDeLaCuenta,
} from "./entradas-de-cuenta-del-proveedor";

const CLAVE = "0b0b0b0b-1111-4222-8333-444444444444";
const PROVEEDOR = "0c0c0c0c-1111-4222-8333-444444444444";
const FACTURA = "0d0d0d0d-1111-4222-8333-444444444444";
const SUCURSAL = "0e0e0e0e-1111-4222-8333-444444444444";
const CAJA = "0f0f0f0f-1111-4222-8333-444444444444";
const base = {
  clave: CLAVE,
  proveedorId: PROVEEDOR,
  fechaDePago: "2026-12-04",
  medios: [{ medio: "TRANSFERENCIA", importe: "1000.00" }],
};

describe("la frontera de «Pagar a cuenta»", () => {
  it("toma solo los campos declarados", () => {
    expect(entradaDePagoACuenta({ ...base, loMasAntiguo: true })).toEqual({
      ok: true,
      valor: { ...base, loMasAntiguo: true },
    });
  });

  it("lo transferido y la empresa no son campos: un campo de más lo invalida", () => {
    for (const de_mas of [
      { importe: "1.00" },
      { empresaId: PROVEEDOR },
      { sucursalId: SUCURSAL },
    ]) {
      expect(entradaDePagoACuenta({ ...base, ...de_mas }).ok).toBe(false);
    }
  });

  it("las facturas elegidas llevan su importe; `loMasAntiguo` solo vale `true`", () => {
    const imputaciones = [{ comprobanteId: FACTURA, importe: "400.00" }];
    expect(entradaDePagoACuenta({ ...base, imputaciones })).toEqual({
      ok: true,
      valor: { ...base, imputaciones },
    });
    expect(entradaDePagoACuenta({ ...base, loMasAntiguo: false }).ok).toBe(false);
    expect(
      entradaDePagoACuenta({ ...base, imputaciones: [{ comprobanteId: "x", importe: "1" }] }).ok,
    ).toBe(false);
  });

  it("cada medio del dominio pasa y uno fuera de la lista, sin medios o con más de seis no", () => {
    for (const medio of MEDIOS_DE_PAGO) {
      expect(entradaDePagoACuenta({ ...base, medios: [{ medio, importe: "1.00" }] }).ok).toBe(true);
    }
    for (const medio of ["CHEQUE", "efectivo", "", null, 1]) {
      expect(entradaDePagoACuenta({ ...base, medios: [{ medio, importe: "1.00" }] }).ok).toBe(
        false,
      );
    }
    expect(entradaDePagoACuenta({ ...base, medios: [] }).ok).toBe(false);
    const siete = Array.from({ length: MEDIOS_DE_PAGO.length + 1 }, () => ({
      medio: "QR",
      importe: "1.00",
    }));
    expect(entradaDePagoACuenta({ ...base, medios: siete }).ok).toBe(false);
  });

  it("con efectivo la caja y el motivo viajan como salida de caja; uno sin el otro llega mal formado y el servidor lo rechaza", () => {
    expect(entradaDePagoACuenta({ ...base, cajaId: CAJA, motivo: "Pago a cuenta" })).toEqual({
      ok: true,
      valor: { ...base, salidaDeCaja: { cajaId: CAJA, motivo: "Pago a cuenta" } },
    });
    expect(entradaDePagoACuenta({ ...base, cajaId: CAJA })).toEqual({
      ok: true,
      valor: { ...base, salidaDeCaja: { cajaId: CAJA, motivo: "" } },
    });
  });

  it("las retenciones llevan su tipo de la lista y descartan lo vacío; «Quitar» no deja rastro", () => {
    expect(
      entradaDePagoACuenta({
        ...base,
        retenciones: [
          {
            tipo: "GANANCIAS",
            importe: "100.00",
            numeroDeCertificado: "",
            referencia: null,
            regimen: "R1",
          },
        ],
      }),
    ).toEqual({
      ok: true,
      valor: { ...base, retenciones: [{ tipo: "GANANCIAS", importe: "100.00", regimen: "R1" }] },
    });
    for (const tipo of TIPOS_DE_RETENCION) {
      expect(entradaDePagoACuenta({ ...base, retenciones: [{ tipo, importe: "1.00" }] }).ok).toBe(
        true,
      );
    }
    expect(
      entradaDePagoACuenta({ ...base, retenciones: [{ tipo: "ARBA", importe: "1.00" }] }).ok,
    ).toBe(false);
    expect(
      entradaDePagoACuenta({
        ...base,
        retenciones: [{ tipo: "SUSS", importe: "1.00", total: "9" }],
      }).ok,
    ).toBe(false);
    expect(entradaDePagoACuenta({ ...base, retenciones: [] })).toEqual({ ok: true, valor: base });
  });

  it("una clave o un proveedor que no son identificadores no pasan", () => {
    expect(entradaDePagoACuenta({ ...base, clave: "1" }).ok).toBe(false);
    expect(entradaDePagoACuenta({ ...base, proveedorId: "' or 1=1" }).ok).toBe(false);
    expect(entradaDePagoACuenta(null).ok).toBe(false);
    expect(entradaDePagoACuenta("texto").ok).toBe(false);
  });
});

describe("la frontera de «Registrar anticipo»", () => {
  it("lleva el reparto por sucursal (o sin sucursal) con su porcentaje como texto", () => {
    const reparto = [
      { sucursalId: SUCURSAL, porcentaje: "33.34" },
      { sucursalId: null, porcentaje: "66.66" },
    ];
    expect(entradaDeAnticipo({ ...base, reparto })).toEqual({
      ok: true,
      valor: { ...base, reparto },
    });
  });

  it("no acepta `imputaciones` ni `loMasAntiguo` (eso es del pago), ni un porcentaje que no es texto, ni más de veinte filas", () => {
    expect(entradaDeAnticipo({ ...base, loMasAntiguo: true }).ok).toBe(false);
    expect(entradaDeAnticipo({ ...base, imputaciones: [] }).ok).toBe(false);
    expect(
      entradaDeAnticipo({ ...base, reparto: [{ sucursalId: SUCURSAL, porcentaje: 100 }] }).ok,
    ).toBe(false);
    const muchas = Array.from({ length: 21 }, () => ({ sucursalId: SUCURSAL, porcentaje: "1" }));
    expect(entradaDeAnticipo({ ...base, reparto: muchas }).ok).toBe(false);
  });
});

describe("la frontera de anular", () => {
  it("un pago y una retención se anulan con su clave y su motivo, nada más", () => {
    const pago = { clave: CLAVE, pagoId: FACTURA, motivo: "Error de carga" };
    expect(entradaDeAnularPagoACuenta(pago)).toEqual({ ok: true, valor: pago });
    const retencion = { clave: CLAVE, retencionId: FACTURA, motivo: "Error de carga" };
    expect(entradaDeAnularRetencion(retencion)).toEqual({ ok: true, valor: retencion });
    expect(entradaDeAnularPagoACuenta({ ...pago, empresaId: CLAVE }).ok).toBe(false);
    expect(entradaDeAnularRetencion({ ...retencion, pagoId: CLAVE }).ok).toBe(false);
    expect(entradaDeAnularPagoACuenta({ ...pago, pagoId: "x" }).ok).toBe(false);
    expect(entradaDeAnularRetencion({ clave: CLAVE, retencionId: FACTURA }).ok).toBe(false);
  });

  it("leer la cuenta de un proveedor pide solo su id", () => {
    expect(entradaDeProveedorDeLaCuenta({ proveedorId: PROVEEDOR })).toEqual({
      ok: true,
      valor: { proveedorId: PROVEEDOR },
    });
    expect(entradaDeProveedorDeLaCuenta({ proveedorId: PROVEEDOR, empresaId: CLAVE }).ok).toBe(
      false,
    );
    expect(entradaDeProveedorDeLaCuenta({ proveedorId: "x" }).ok).toBe(false);
  });
});
