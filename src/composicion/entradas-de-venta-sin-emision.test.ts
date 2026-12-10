import { describe, expect, it } from "vitest";
import {
  entradaDeAltaDePunto,
  entradaDeCambiarEstadoDePunto,
  entradaDeCorregirNumeroInicial,
  entradaDeCrearConcepto,
  entradaDeDesactivarConcepto,
  entradaDeLasFacturasParaUnaNota,
  entradaDeLista,
  entradaDeLosDatosParaCargar,
  entradaDelTopeDelComprobante,
} from "./entradas-de-venta-sin-emision";

const ID = "11111111-1111-4111-8111-111111111111";
const OTRO = "22222222-2222-4222-8222-222222222222";

describe("la frontera de «Comprobantes de venta cargados» (CVC-3a)", () => {
  const alta = {
    clave: "clave-del-intento-0001",
    emisorId: ID,
    sucursalId: OTRO,
    numero: 3,
    numerosIniciales: [{ tipo: "FACTURA_A", numero: 98 }],
  };

  it("el alta lleva solo lo permitido", () => {
    const r = entradaDeAltaDePunto(alta);
    expect(r.ok && r.valor).toEqual(alta);
  });

  it.each(["empresaId", "creadoPor", "estado", "version"])(
    "una clave de más (%s) hace inválido el pedido: no llega al caso de uso",
    (extra) => {
      expect(entradaDeAltaDePunto({ ...alta, [extra]: "x" }).ok).toBe(false);
    },
  );

  it("el número y la versión aceptan texto de dígitos, no negativos ni decimales", () => {
    expect(entradaDeAltaDePunto({ ...alta, numero: "7" }).ok).toBe(true);
    for (const malo of ["-1", "3.5", "1e3", ""]) {
      expect(entradaDeAltaDePunto({ ...alta, numero: malo }).ok).toBe(false);
    }
  });

  it("los identificadores tienen que ser UUID y los números iniciales no pasan de doce", () => {
    expect(entradaDeAltaDePunto({ ...alta, emisorId: "no-es-uuid" }).ok).toBe(false);
    const trece = Array.from({ length: 13 }, (_, i) => ({ tipo: `T${String(i)}`, numero: 1 }));
    expect(entradaDeAltaDePunto({ ...alta, numerosIniciales: trece }).ok).toBe(false);
    expect(
      entradaDeAltaDePunto({ ...alta, numerosIniciales: [{ tipo: "A", numero: 1, extra: 1 }] }).ok,
    ).toBe(false);
  });

  it("desactivar, reactivar, corregir el inicial y los conceptos validan su forma", () => {
    expect(entradaDeCambiarEstadoDePunto({ puntoId: ID, versionEsperada: 2 }).ok).toBe(true);
    expect(entradaDeCambiarEstadoDePunto({ puntoId: ID }).ok).toBe(false);
    expect(entradaDeCorregirNumeroInicial({ puntoId: ID, tipo: "FACTURA_A", numero: 5 }).ok).toBe(
      true,
    );
    expect(
      entradaDeCorregirNumeroInicial({ puntoId: ID, tipo: "FACTURA_A", numero: 5, version: 1 }).ok,
    ).toBe(false);
    expect(
      entradaDeCrearConcepto({
        clave: "clave-del-intento-0002",
        nombre: "Alojamiento",
        alicuotaPorDefecto: "21",
      }).ok,
    ).toBe(true);
    expect(
      entradaDeCrearConcepto({
        clave: "clave-del-intento-0002",
        nombre: "Alojamiento",
        alicuotaPorDefecto: "21",
        activo: false,
      }).ok,
    ).toBe(false);
    expect(entradaDeDesactivarConcepto({ conceptoId: ID, versionEsperada: 1 }).ok).toBe(true);
    expect(entradaDeDesactivarConcepto({ conceptoId: "x", versionEsperada: 1 }).ok).toBe(false);
  });

  it("la lista solo acepta `incluirDesactivados` como booleano", () => {
    expect(entradaDeLista({}).ok).toBe(true);
    expect(entradaDeLista(undefined).ok).toBe(true);
    expect(entradaDeLista({ incluirDesactivados: true }).ok).toBe(true);
    expect(entradaDeLista({ incluirDesactivados: "si" }).ok).toBe(false);
    expect(entradaDeLista({ empresaId: ID }).ok).toBe(false);
  });

  it("las lecturas del formulario de carga solo aceptan lo declarado (CVC-3c-1)", () => {
    expect(entradaDeLosDatosParaCargar(undefined).ok).toBe(true);
    expect(entradaDeLosDatosParaCargar({ sucursalElegida: ID, fecha: "2026-12-01" }).ok).toBe(true);
    expect(entradaDeLosDatosParaCargar({ sucursalElegida: "x" }).ok).toBe(false);
    expect(entradaDeLosDatosParaCargar({ fecha: "1/12/2026" }).ok).toBe(false);
    expect(entradaDeLosDatosParaCargar({ empresaId: ID }).ok).toBe(false);
    expect(entradaDeLasFacturasParaUnaNota({ sucursalElegida: ID, numero: "12" }).ok).toBe(true);
    expect(entradaDeLasFacturasParaUnaNota({ texto: "Pérez" }).ok).toBe(true);
    expect(entradaDeLasFacturasParaUnaNota({ numero: "1.5" }).ok).toBe(false);
    expect(entradaDeLasFacturasParaUnaNota({ empresaId: ID }).ok).toBe(false);
    expect(entradaDelTopeDelComprobante({ fecha: "2026-12-01", total: "10.00" }).ok).toBe(true);
    expect(entradaDelTopeDelComprobante({ fecha: "2026-12-01" }).ok).toBe(false);
    expect(entradaDelTopeDelComprobante({ fecha: "2026-12-01", total: 10 }).ok).toBe(false);
  });
});
