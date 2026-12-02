import { describe, expect, it } from "vitest";
import { CLAVES_DE_REDES, redesConLink } from "./redes";
import type { VistaDeRedes } from "./vista";

const TODAS: VistaDeRedes = {
  instagram: "https://www.instagram.com/hotel",
  whatsapp: "https://wa.me/5492991234567",
  ubicacion: "https://maps.example/hotel",
  facebook: "https://www.facebook.com/hotel",
};
const NINGUNA: VistaDeRedes = { instagram: null, whatsapp: null, ubicacion: null, facebook: null };

describe("redesConLink", () => {
  it("el orden de las redes es el de la maqueta: Instagram, WhatsApp, ubicación y Facebook", () => {
    expect(CLAVES_DE_REDES).toEqual(["instagram", "whatsapp", "ubicacion", "facebook"]);
    expect(redesConLink(TODAS).map((r) => r.red)).toEqual([...CLAVES_DE_REDES]);
  });

  it("devuelve el link tal cual, junto a su red", () => {
    expect(redesConLink(TODAS)).toEqual([
      { red: "instagram", href: "https://www.instagram.com/hotel" },
      { red: "whatsapp", href: "https://wa.me/5492991234567" },
      { red: "ubicacion", href: "https://maps.example/hotel" },
      { red: "facebook", href: "https://www.facebook.com/hotel" },
    ]);
  });

  it("sin links no hay redes, y cada una aparece solo si tiene el suyo", () => {
    expect(redesConLink(NINGUNA)).toEqual([]);
    expect(redesConLink({ ...NINGUNA, facebook: TODAS.facebook }).map((r) => r.red)).toEqual([
      "facebook",
    ]);
    expect(redesConLink({ ...TODAS, whatsapp: null, instagram: null }).map((r) => r.red)).toEqual([
      "ubicacion",
      "facebook",
    ]);
  });

  it.each([
    "javascript:alert(1)",
    "data:text/html,<b>x</b>",
    "http://wa.me/1",
    "//wa.me/1",
    "wa.me/1",
    "HTTPS://wa.me/1",
    " https://wa.me/1",
    "",
  ])("un link que no empieza con https:// no se dibuja: %j", (href) => {
    expect(redesConLink({ ...NINGUNA, whatsapp: href })).toEqual([]);
  });
});
