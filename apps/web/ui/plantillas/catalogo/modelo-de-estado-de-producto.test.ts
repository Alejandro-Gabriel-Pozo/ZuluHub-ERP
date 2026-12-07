import { describe, expect, it } from "vitest";
import { armarElEstadoDelProducto } from "./modelo-de-estado-de-producto";

describe("armarElEstadoDelProducto", () => {
  it("activo: sin marca y el botón pide desactivar", () => {
    expect(armarElEstadoDelProducto(true, true)).toEqual({
      activoPedido: false,
      marca: null,
      boton: "Desactivar",
      puede: true,
    });
  });

  it("desactivado: con la marca y el botón pide reactivar", () => {
    expect(armarElEstadoDelProducto(false, true)).toEqual({
      activoPedido: true,
      marca: "Desactivado",
      boton: "Reactivar",
      puede: true,
    });
  });

  it("sin permiso el botón sigue ahí pero apagado", () => {
    expect(armarElEstadoDelProducto(true, false).puede).toBe(false);
  });
});
