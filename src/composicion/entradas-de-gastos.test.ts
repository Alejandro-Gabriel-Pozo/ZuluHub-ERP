import { describe, expect, it } from "vitest";
import {
  entradaDeAjustarImputacion,
  entradaDeAnularGasto,
  entradaDeRegistrarGasto,
} from "./entradas-de-gastos";

const ID = "0b0b0b0b-1111-4222-8333-444444444444";
const RUBRO = "0c0c0c0c-1111-4222-8333-444444444444";

const gasto = (cambios: Record<string, unknown> = {}) => ({
  tipo: "FACTURA_A",
  puntoDeVenta: 5,
  numero: "123",
  fecha: "2026-10-15",
  renglones: [{ rubroId: RUBRO, neto: "10000.00", alicuota: "21" }],
  totalSegunFactura: "12100.00",
  imputaciones: [
    { sucursalId: ID, porcentaje: "60" },
    { sucursalId: null, porcentaje: "40" },
  ],
  ...cambios,
});
const pedido = (cambios: Record<string, unknown> = {}) => ({
  clave: ID,
  proveedorId: ID,
  gasto: gasto(cambios),
});

describe("la frontera de «Nuevo gasto»", () => {
  it("toma solo lo declarado; el número que viaja como texto de dígitos es un entero; los opcionales en blanco son «no hay»", () => {
    const r = entradaDeRegistrarGasto(
      pedido({
        vencimientoDePago: "  ",
        periodo: "",
        percepciones: [],
        cuitDelProveedor: "",
        condicionIva: undefined,
      }),
    );
    expect(r).toEqual({
      ok: true,
      valor: {
        clave: ID,
        proveedorId: ID,
        gasto: {
          tipo: "FACTURA_A",
          puntoDeVenta: 5,
          numero: 123,
          fecha: "2026-10-15",
          vencimientoDePago: null,
          periodo: null,
          renglones: [{ rubroId: RUBRO, neto: "10000.00", alicuota: "21" }],
          percepciones: [],
          totalSegunFactura: "12100.00",
          cuitDelProveedor: null,
          condicionIva: null,
          motivoDeLaDiferencia: null,
          imputaciones: [
            { sucursalId: ID, porcentaje: "60" },
            { sucursalId: null, porcentaje: "40" },
          ],
        },
      },
    });
  });

  it("el motivo de la diferencia (COM-02b) llega como texto de 1 a 500 caracteres; ausente o null es «no hay»; vacío, solo espacios, sin letra, de más de 500, de varias líneas o que no es un texto se rechaza", () => {
    const con = (motivoDeLaDiferencia: unknown) =>
      entradaDeRegistrarGasto(pedido({ motivoDeLaDiferencia }));
    const bueno = con("El proveedor redondeó el total a mano");
    expect(bueno.ok && bueno.valor.gasto.motivoDeLaDiferencia).toBe(
      "El proveedor redondeó el total a mano",
    );
    expect(con("x".repeat(500)).ok).toBe(true);
    for (const sinMotivo of [undefined, null]) {
      const r = con(sinMotivo);
      expect(r.ok && r.valor.gasto.motivoDeLaDiferencia).toBeNull();
    }
    for (const malo of ["", "   ", "x".repeat(501), "1234", "primera\nsegunda", 12, true, {}])
      expect(con(malo).ok, JSON.stringify(malo)).toBe(false);
  });

  it("una sucursal ausente es «sin sucursal» y una B no lleva alícuota", () => {
    const r = entradaDeRegistrarGasto(
      pedido({
        tipo: "FACTURA_B",
        renglones: [{ rubroId: RUBRO, neto: "5" }],
        imputaciones: [{ porcentaje: "100" }],
        periodo: "2026-10",
        vencimientoDePago: "2026-11-01",
        percepciones: [{ tipo: "PERCEPCION_IVA", importe: "3.50" }],
        cuitDelProveedor: "20123456786",
        condicionIva: "RESPONSABLE_INSCRIPTO",
      }),
    );
    expect(r).toMatchObject({
      ok: true,
      valor: {
        gasto: {
          renglones: [{ rubroId: RUBRO, neto: "5", alicuota: null }],
          imputaciones: [{ sucursalId: null, porcentaje: "100" }],
          periodo: "2026-10",
          vencimientoDePago: "2026-11-01",
          percepciones: [{ tipo: "PERCEPCION_IVA", importe: "3.50", descripcion: null }],
          cuitDelProveedor: "20123456786",
          condicionIva: "RESPONSABLE_INSCRIPTO",
          motivoDeLaDiferencia: null,
        },
      },
    });
  });

  it("rechaza lo que no es la forma y toda clave de más (empresa, persona, estado, importes calculados, sucursal suelta)", () => {
    const malos: unknown[] = [
      null,
      "texto",
      {},
      { ...pedido(), clave: "no-es-uuid" },
      { ...pedido(), proveedorId: "x" },
      { ...pedido(), empresaId: ID },
      { ...pedido(), personaId: ID },
      { ...pedido(), estado: "A_PAGAR" },
      { ...pedido(), gasto: undefined },
      pedido({ tipo: "OTRO" }),
      pedido({ puntoDeVenta: "1.5" }),
      pedido({ numero: -1 }),
      pedido({ fecha: 20261015 }),
      pedido({ renglones: [] }),
      pedido({ renglones: [{ rubroId: "x", neto: "1" }] }),
      pedido({ renglones: [{ rubroId: RUBRO, neto: 5 }] }),
      pedido({ renglones: [{ rubroId: RUBRO, neto: "1", alicuota: "99" }] }),
      pedido({ renglones: [{ rubroId: RUBRO, neto: "1", netoDeLinea: "1" }] }),
      pedido({ renglones: [{ rubroId: RUBRO, neto: "1", productoId: ID }] }),
      pedido({ totalSegunFactura: 12100 }),
      pedido({ totalCalculado: "1" }),
      pedido({ sucursalId: ID }),
      pedido({ imputaciones: [] }),
      pedido({ imputaciones: [{ sucursalId: "x", porcentaje: "100" }] }),
      pedido({ imputaciones: [{ sucursalId: ID, porcentaje: 100 }] }),
      pedido({ imputaciones: [{ sucursalId: ID, porcentaje: "100", importe: "1" }] }),
      pedido({ percepciones: 3 }),
      pedido({ percepciones: "3.50" }),
      pedido({ percepciones: [{ tipo: "PERCEPCION_SIN_CLASIFICAR", importe: "1" }] }),
    ];
    for (const malo of malos) {
      expect(entradaDeRegistrarGasto(malo), JSON.stringify(malo)).toMatchObject({ ok: false });
    }
  });
});

describe("la frontera de «Ajustar imputación» (GS-3)", () => {
  const ajuste = (cambios: Record<string, unknown> = {}) => ({
    clave: ID,
    comprobanteId: RUBRO,
    sobreAjuste: 0,
    motivo: "El medidor es compartido",
    imputaciones: [
      { sucursalId: ID, porcentaje: "60" },
      { sucursalId: null, porcentaje: "40" },
    ],
    ...cambios,
  });

  it("toma solo lo declarado; el ajuste que se vio puede viajar como texto de dígitos; «sin sucursal» llega como null", () => {
    expect(entradaDeAjustarImputacion(ajuste({ sobreAjuste: "2" }))).toEqual({
      ok: true,
      valor: {
        clave: ID,
        comprobanteId: RUBRO,
        sobreAjuste: 2,
        motivo: "El medidor es compartido",
        imputaciones: [
          { sucursalId: ID, porcentaje: "60" },
          { sucursalId: null, porcentaje: "40" },
        ],
      },
    });
    expect(
      entradaDeAjustarImputacion(ajuste({ imputaciones: [{ porcentaje: "100" }] })),
    ).toMatchObject({
      ok: true,
      valor: { imputaciones: [{ sucursalId: null, porcentaje: "100" }] },
    });
  });

  it("rechaza lo que no es de la lista: claves de más (la empresa, el cargo, quién ajusta), ids rotos, un ajuste negativo o fraccionario, un motivo que no es texto y un reparto vacío", () => {
    const malos: unknown[] = [
      null,
      "x",
      [],
      { ...ajuste(), empresaId: ID },
      { ...ajuste(), personaId: ID },
      { ...ajuste(), importe: "1.00" },
      ajuste({ clave: "no-es-uuid" }),
      ajuste({ comprobanteId: "x" }),
      ajuste({ sobreAjuste: -1 }),
      ajuste({ sobreAjuste: "1.5" }),
      ajuste({ sobreAjuste: undefined }),
      ajuste({ motivo: 5 }),
      ajuste({ motivo: undefined }),
      ajuste({ motivo: "x".repeat(1001) }),
      ajuste({ imputaciones: [] }),
      ajuste({ imputaciones: [{ sucursalId: "x", porcentaje: "100" }] }),
      ajuste({ imputaciones: [{ sucursalId: ID, porcentaje: 100 }] }),
      ajuste({ imputaciones: [{ sucursalId: ID, porcentaje: "100", importe: "1" }] }),
    ];
    for (const malo of malos) {
      expect(entradaDeAjustarImputacion(malo), JSON.stringify(malo)).toMatchObject({ ok: false });
    }
  });
});

describe("la frontera de «Anular» un gasto (GS-3)", () => {
  it("toma el gasto y el motivo y nada más", () => {
    expect(entradaDeAnularGasto({ comprobanteId: ID, motivo: "Se cargó mal" })).toEqual({
      ok: true,
      valor: { comprobanteId: ID, motivo: "Se cargó mal" },
    });
    for (const malo of [
      null,
      { comprobanteId: ID },
      { motivo: "x" },
      { comprobanteId: "x", motivo: "x" },
      { comprobanteId: ID, motivo: 5 },
      { comprobanteId: ID, motivo: "x".repeat(1001) },
      { comprobanteId: ID, motivo: "x", empresaId: ID },
      { comprobanteId: ID, motivo: "x", anuladoPor: ID },
    ]) {
      expect(entradaDeAnularGasto(malo), JSON.stringify(malo)).toMatchObject({ ok: false });
    }
  });
});
