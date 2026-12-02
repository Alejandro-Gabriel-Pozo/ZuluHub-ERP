import { describe, expect, it } from "vitest";
import { CATALOGO_DE_TEXTOS } from "../../vocabulario/catalogo";
import { textosDeVidriera } from "./textos";

describe("textosDeVidriera", () => {
  const porDefecto = textosDeVidriera({});

  it("sin vocabulario de marca usa los textos por defecto del catálogo", () => {
    expect(porDefecto.libroMenu).toBe("Menú");
    expect([
      porDefecto.libroRedInstagram,
      porDefecto.libroRedWhatsapp,
      porDefecto.libroRedUbicacion,
      porDefecto.libroRedFacebook,
    ]).toEqual(["Instagram", "WhatsApp", "Ubicación", "Facebook"]);
    expect(porDefecto.conAEleccion).toBe("Con {grupo} a elección");
    expect(porDefecto.agotado).toBe("Agotado");
    expect(porDefecto.volver).toBe("Volver a la carta");
    expect(porDefecto.enlaceCopiado).toBe("Enlace copiado");
    expect(porDefecto.buscarUnResultado).toBe("1 resultado");
  });

  it("la carta pública ya no tiene textos de «Letra» ni de «Ver como lista» (dueño, 01/12/2026)", () => {
    const claves = Object.keys(CATALOGO_DE_TEXTOS).filter((c) => c.startsWith("vidriera."));
    expect(claves.filter((c) => c.startsWith("vidriera.letra"))).toEqual([]);
    expect(claves.filter((c) => c.includes("ver_como"))).toEqual([]);
    expect(Object.keys(porDefecto).filter((c) => /letra|verComo/i.test(c))).toEqual([]);
  });

  it("los marcadores quedan a la vista para que la pantalla ponga el dato", () => {
    expect(porDefecto.buscarResultados).toContain("{cantidad}");
    expect(porDefecto.buscarSinResultados).toContain("{texto}");
    expect(porDefecto.conAEleccion).toContain("{grupo}");
  });

  it("el vocabulario de la marca reemplaza la redacción", () => {
    const propio = textosDeVidriera({ "vidriera.producto.agotado": "Sin stock" });
    expect(propio.agotado).toBe("Sin stock");
    expect(propio.volver).toBe("Volver a la carta");
  });

  it("cada clave de la carta del catálogo se usa en algún texto: ninguna queda huérfana", () => {
    const usadas = new Set(Object.values(porDefecto));
    const deLaVidriera = Object.entries(CATALOGO_DE_TEXTOS).filter(([c]) =>
      c.startsWith("vidriera."),
    );
    expect(deLaVidriera.length).toBe(Object.keys(porDefecto).length);
    for (const [clave, definicion] of deLaVidriera) {
      expect(usadas.has(definicion.porDefecto), clave).toBe(true);
    }
  });
});
