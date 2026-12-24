import { describe, expect, it } from "vitest";
import { armarElHistorial, type RastroParaLaPantalla } from "./modelo-del-historial";
import type { TextosDelHistorial } from "./textos-del-historial";

const TEXTOS: TextosDelHistorial = {
  pedido: "Pedido",
  pago: "Pago",
  correccion: "Corrección",
  conciliaciones: "Conciliaciones",
  facturaAnulada: "Anulada",
  anulado: "Anulado",
  anularPedido: "Anular un pedido de pago",
  cargadaPor: "Cargada por",
  quienYCuando: (persona, cuando) => `${persona} · ${cuando}`,
};
const hecho = (
  tipo: RastroParaLaPantalla["hechos"][number]["tipo"],
  persona: string | null,
): RastroParaLaPantalla["hechos"][number] => ({
  tipo,
  cuando: "2026-12-17T15:30:00.000Z",
  persona,
  numeroDelPedido: null,
  pedidoParaAnular: null,
  fechaDePago: null,
});

describe("el historial de la factura", () => {
  it("cada hecho lleva su palabra aprobada; lo anulado, «palabra · Anulado»; con persona «persona · fecha», sin ella solo la fecha y hora de Argentina", () => {
    const filas = armarElHistorial(
      {
        hechos: [
          hecho("FACTURA_ANULADA", "a@h.test"),
          hecho("PEDIDO_DE_PAGO", "b@h.test"),
          hecho("PEDIDO_ANULADO", null),
          hecho("PAGO_DECLARADO", null),
          hecho("PAGO_ANULADO", null),
          hecho("CONCILIACION", null),
          hecho("CONCILIACION_ANULADA", null),
          hecho("CORRECCION", "c@h.test"),
          hecho("FACTURA_CARGADA", "d@h.test"),
        ],
      },
      TEXTOS,
    );
    expect(filas.map((f) => f.hecho)).toEqual([
      "Anulada",
      "Pedido",
      "Pedido · Anulado",
      "Pago",
      "Pago · Anulado",
      "Conciliaciones",
      "Conciliaciones · Anulado",
      "Corrección",
      "Cargada por",
    ]);
    expect(filas.map((f) => f.detalle)).toEqual([
      "a@h.test · 17/12/2026 12:30",
      "b@h.test · 17/12/2026 12:30",
      "17/12/2026 12:30",
      "17/12/2026 12:30",
      "17/12/2026 12:30",
      "17/12/2026 12:30",
      "17/12/2026 12:30",
      "c@h.test · 17/12/2026 12:30",
      "d@h.test · 17/12/2026 12:30",
    ]);
    expect(new Set(filas.map((f) => f.clave)).size).toBe(filas.length);
  });

  it("los intentos de correo no se dibujan y sin hechos no hay filas", () => {
    expect(armarElHistorial({ hechos: [hecho("CORREO_DEL_PEDIDO", null)] }, TEXTOS)).toEqual([]);
    expect(armarElHistorial({ hechos: [] }, TEXTOS)).toEqual([]);
  });
});
