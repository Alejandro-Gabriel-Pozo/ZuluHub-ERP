import { describe, expect, it, vi } from "vitest";
import { direccionConCursor, paginaSiguienteDe } from "./paginacion-por-cursor";

/** La dirección con cursor y el enlace «Página siguiente» de las listas paginadas por cursor. */
describe("direccionConCursor", () => {
  it("sin cursor es la lista tal cual", () => {
    expect(direccionConCursor("/compras/recepciones", null)).toBe("/compras/recepciones");
  });

  it("con cursor agrega ?despues=…, codificado para viajar en la dirección", () => {
    expect(direccionConCursor("/compras/facturas", "abc123")).toBe(
      "/compras/facturas?despues=abc123",
    );
    const raro = "a+b/c=d&e f";
    const direccion = direccionConCursor("/lista", raro);
    expect(direccion).not.toContain(" ");
    expect(direccion.split("?")).toHaveLength(2);
    // Lo que el servidor lee de la dirección es exactamente el cursor que se armó (un solo parámetro).
    const parametros = new URLSearchParams(direccion.split("?")[1]);
    expect([...parametros.keys()]).toEqual(["despues"]);
    expect(parametros.get("despues")).toBe(raro);
  });
});

describe("paginaSiguienteDe", () => {
  it("sin cursor (última página) no hay enlace y no arma ninguna dirección", () => {
    const direccion = vi.fn((despues: string) => `/x?despues=${despues}`);
    expect(paginaSiguienteDe(null, "Página siguiente", direccion)).toBeNull();
    expect(direccion).not.toHaveBeenCalled();
  });

  it("con cursor lleva el texto resuelto y la dirección que arma quien llama", () => {
    expect(
      paginaSiguienteDe("c1", "Página siguiente", (despues) => `/x?despues=${despues}`),
    ).toEqual({ texto: "Página siguiente", href: "/x?despues=c1" });
  });
});
