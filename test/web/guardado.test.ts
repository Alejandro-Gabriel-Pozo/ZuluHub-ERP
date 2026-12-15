import { describe, expect, it } from "vitest";
import { conAvisoDeGuardado, seGuardo } from "../../apps/web/ui/patrones/guardado";

/**
 * La marca de «se guardó» (H17 de Usuario 0): la acción redirige con `?guardado=1` y la pantalla solo acepta ese valor exacto. Cualquier otra cosa, o dos valores, se ignora (lista cerrada: ante la duda no avisa).
 */
describe("la marca de guardado", () => {
  it("la ruta lleva ?guardado=1", () => {
    expect(conAvisoDeGuardado("/catalogo/productos/p1")).toBe("/catalogo/productos/p1?guardado=1");
    expect(conAvisoDeGuardado("/catalogo/productos/p1/precios")).toBe(
      "/catalogo/productos/p1/precios?guardado=1",
    );
  });

  it("solo el valor exacto «1» se acepta", () => {
    expect(seGuardo({ guardado: "1" })).toBe(true);
    for (const valor of [
      undefined,
      "",
      "0",
      "2",
      "true",
      "on",
      " 1",
      "1 ",
      "01",
      ["1"],
      ["1", "1"],
    ]) {
      expect(seGuardo({ guardado: valor })).toBe(false);
    }
    expect(seGuardo({})).toBe(false);
    expect(seGuardo(undefined)).toBe(false);
    expect(seGuardo({ otro: "1" })).toBe(false);
  });

  it("lo que arma la acción es lo que acepta la pantalla", () => {
    const direccion = new URL(conAvisoDeGuardado("/x"), "https://app.ejemplo");
    expect(seGuardo(Object.fromEntries(direccion.searchParams))).toBe(true);
  });
});
