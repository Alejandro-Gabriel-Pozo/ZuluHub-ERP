import { describe, expect, it } from "vitest";
import { llenarMarcadores } from "../../apps/web/ui/plantillas/promociones/plantilla-de-texto";
import { textosDePromocion } from "../../apps/web/ui/plantillas/promociones/textos-de-promocion";

/**
 * Los textos de «Nueva promoción» cruzan de la página (servidor) a la pantalla (cliente): tienen que ser TEXTO plano, sin funciones (React no deja pasar una función a un componente de
 * cliente y la página se rompe en el navegador, aunque la pantalla sola ande). Previene: el error que solo se ve en la app real. Chequeo del recorrido: `test/recorrido/promociones.recorrido.ts`.
 */
describe("textosDePromocion", () => {
  it("todo valor es un texto no vacío y los dos con marcadores traen sus marcadores", () => {
    const textos = textosDePromocion();
    for (const [clave, valor] of Object.entries(textos)) {
      expect(typeof valor, clave).toBe("string");
      expect(valor, clave).not.toBe("");
    }
    expect(JSON.parse(JSON.stringify(textos))).toEqual(textos);
    expect(textos.nDeM).toBe("{n} de {m}");
    expect(textos.eligeElCliente).toBe("Elige el cliente: {medidas}");
  });
});

describe("llenarMarcadores", () => {
  it("llena cada marcador, deja a la vista el que no tiene valor y no vuelve a expandir un valor que parece marcador", () => {
    expect(llenarMarcadores("{n} de {m}", { n: 2, m: 5 })).toBe("2 de 5");
    expect(llenarMarcadores("{n} de {m}", { n: 2 })).toBe("2 de {m}");
    expect(llenarMarcadores("{n}", { n: "{m}", m: "x" })).toBe("{m}");
    expect(llenarMarcadores("Elige el cliente: {medidas}", { medidas: "Chico o Mediano" })).toBe(
      "Elige el cliente: Chico o Mediano",
    );
    expect(llenarMarcadores("sin marcadores", { n: 1 })).toBe("sin marcadores");
  });
});
