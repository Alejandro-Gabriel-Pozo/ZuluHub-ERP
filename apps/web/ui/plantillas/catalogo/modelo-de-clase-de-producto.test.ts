import { describe, expect, it } from "vitest";
import { armarLaClaseDelProducto } from "./modelo-de-clase-de-producto";

describe("armarLaClaseDelProducto", () => {
  it.each(["VENDIBLE", "REVENTA"] as const)(
    "ofrece pasar a %s con el botón «Cambiar clase»",
    (clase) => {
      expect(armarLaClaseDelProducto(clase, true)).toEqual({
        claseNueva: clase,
        boton: "Cambiar clase",
        puede: true,
      });
    },
  );

  it("una clase que no se cambia no dibuja nada", () => {
    expect(armarLaClaseDelProducto(null, true)).toBeNull();
  });

  it("sin permiso el botón sigue ahí pero apagado", () => {
    expect(armarLaClaseDelProducto("REVENTA", false)?.puede).toBe(false);
  });
});
