import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ redirect: () => undefined }));
const { pedidoDeLaReserva } = await import("../../apps/web/servidor/pedido-de-reserva");

/**
 * Del formulario de «Cargar reserva» al pedido: solo se leen los campos declarados, los opcionales vacíos son ausentes, la clave de creación y el id de cada estadía son los de la página (nunca los del
 * formulario) y cada tarjeta se lee por posición. Previene: que el navegador mande la sucursal, un id propio o un campo de más, y que un reintento cambie los ids.
 */
const IDS = ["e-0", "e-1", "e-2"];
const formulario = (campos: Record<string, string>): FormData => {
  const f = new FormData();
  for (const [k, v] of Object.entries(campos)) f.set(k, v);
  return f;
};
const TARJETA = (i: number, resto: Record<string, string> = {}): Record<string, string> => ({
  [`h${i}.habitacionId`]: `hab-${i}`,
  [`h${i}.entrada`]: "2026-12-12",
  [`h${i}.salida`]: "2026-12-14",
  [`h${i}.armadoId`]: `arm-${i}`,
  [`h${i}.camaId`]: `cama-${i}`,
  [`h${i}.adultos`]: "2",
  [`h${i}.menores`]: "0",
  [`h${i}.importePactado`]: "1500.50",
  ...resto,
});

describe("pedidoDeLaReserva", () => {
  it("arma el huésped, la nota y una habitación por tarjeta, con la clave y los ids de la página", () => {
    const pedido = pedidoDeLaReserva(
      "reserva-1",
      IDS,
      formulario({
        titular: "Pérez, Ana",
        telefono: "+54 299 4000000",
        email: "ana@ejemplo.com",
        documentoTipo: "DNI",
        documentoNumero: "12.345.678",
        nota: "Llega tarde",
        ...TARJETA(0),
        ...TARJETA(1),
      }),
    );
    expect(pedido).toEqual({
      claveDeCreacion: "reserva-1",
      titular: "Pérez, Ana",
      telefono: "+54 299 4000000",
      email: "ana@ejemplo.com",
      documentoTipo: "DNI",
      documentoNumero: "12.345.678",
      nota: "Llega tarde",
      habitaciones: [
        {
          id: "e-0",
          habitacionId: "hab-0",
          entrada: "2026-12-12",
          salida: "2026-12-14",
          armadoId: "arm-0",
          camaId: "cama-0",
          adultos: "2",
          menores: "0",
          importePactado: "1500.50",
        },
        {
          id: "e-1",
          habitacionId: "hab-1",
          entrada: "2026-12-12",
          salida: "2026-12-14",
          armadoId: "arm-1",
          camaId: "cama-1",
          adultos: "2",
          menores: "0",
          importePactado: "1500.50",
        },
      ],
    });
  });

  it("lo opcional vacío o que falta es ausente: contacto, documento, nota, cama e importe", () => {
    const pedido = pedidoDeLaReserva(
      "r",
      IDS,
      formulario({
        titular: "Ana",
        telefono: "",
        email: "",
        documentoTipo: "",
        documentoNumero: "",
        nota: "",
        ...TARJETA(0, { "h0.camaId": "", "h0.importePactado": "" }),
      }),
    );
    expect(Object.keys(pedido).sort()).toEqual(["claveDeCreacion", "habitaciones", "titular"]);
    const primera = (pedido["habitaciones"] as Record<string, unknown>[])[0] ?? {};
    expect(Object.keys(primera).sort()).toEqual([
      "adultos",
      "armadoId",
      "entrada",
      "habitacionId",
      "id",
      "menores",
      "salida",
    ]);
  });

  it("un campo obligatorio vacío o ausente va vacío (lo rechaza el servidor): nunca se inventa", () => {
    const pedido = pedidoDeLaReserva("r", IDS, formulario({ "h0.habitacionId": "hab" }));
    expect(pedido["titular"]).toBe("");
    expect((pedido["habitaciones"] as Record<string, unknown>[])[0]).toMatchObject({
      habitacionId: "hab",
      entrada: "",
      armadoId: "",
      adultos: "",
    });
  });

  it("las tarjetas se leen por posición (aunque falte una) y se les da el id de la página en ese orden", () => {
    const pedido = pedidoDeLaReserva(
      "r",
      IDS,
      formulario({ titular: "Ana", ...TARJETA(2), ...TARJETA(0) }),
    );
    const habitaciones = pedido["habitaciones"] as Record<string, unknown>[];
    expect(habitaciones.map((h) => [h["id"], h["habitacionId"]])).toEqual([
      ["e-0", "hab-0"],
      ["e-1", "hab-2"],
    ]);
  });

  it("de más tarjetas que ids, las de más van sin id (lo rechaza el servidor)", () => {
    const pedido = pedidoDeLaReserva(
      "r",
      ["e-0"],
      formulario({ titular: "Ana", ...TARJETA(0), ...TARJETA(1) }),
    );
    expect((pedido["habitaciones"] as Record<string, unknown>[])[1]?.["id"]).toBeUndefined();
  });

  it("lo que mande el navegador fuera de la lista (sucursal, empresa, persona, un id, un campo de más) no se mira", () => {
    const pedido = pedidoDeLaReserva(
      "r",
      IDS,
      formulario({
        titular: "Ana",
        sucursalId: "otra",
        empresaId: "otra",
        personaId: "otra",
        claveDeCreacion: "mia",
        id: "mio",
        ...TARJETA(0, { "h0.id": "mio", "h0.estado": "FINALIZADA", "h0.sucursalId": "otra" }),
      }),
    );
    expect(pedido["claveDeCreacion"]).toBe("r");
    expect(JSON.stringify(pedido)).not.toContain("otra");
    const primera = (pedido["habitaciones"] as Record<string, unknown>[])[0] ?? {};
    expect(primera["id"]).toBe("e-0");
    expect(Object.keys(primera)).not.toContain("estado");
    expect(Object.keys(pedido)).not.toContain("sucursalId");
  });
});
