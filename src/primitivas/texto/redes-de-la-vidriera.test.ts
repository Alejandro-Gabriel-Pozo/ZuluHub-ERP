import { describe, expect, it } from "vitest";
import { REDES_DE_CARTA, enlaceDeLaRed, redDeCartaDesdeTexto } from "./redes-de-la-vidriera";

const valida = (red: Parameters<typeof redDeCartaDesdeTexto>[0], texto: string) =>
  redDeCartaDesdeTexto(red, texto);

describe("redDeCartaDesdeTexto", () => {
  it("Instagram: sólo instagram.com por https, con un usuario de letras, números, punto, guion y guion bajo", () => {
    for (const bueno of [
      "https://instagram.com/mi.hotel",
      "https://www.instagram.com/mi_hotel/",
      "https://www.instagram.com/mi-hotel?igsh=abc123",
    ])
      expect(valida("INSTAGRAM", bueno), bueno).toEqual({ ok: true, valor: bueno });
    for (const malo of [
      "http://instagram.com/mi",
      "https://instagram.com.malo.com/mi",
      "https://evil.com/instagram.com/mi",
      "https://user@instagram.com/mi",
      "https://instagram.com:8080/mi",
      "https://instagram.com/mi#frag",
      "https://instagram.com/",
      "https://instagram.com/mi hotel",
      "https://instagram.com/mi/otro",
      "https://xinstagram.com/mi",
      "javascript:alert(1)",
      "//instagram.com/mi",
      "instagram.com/mi",
    ])
      expect(valida("INSTAGRAM", malo), JSON.stringify(malo)).toEqual({
        ok: false,
        error: "RED_DE_CARTA_INVALIDA",
      });
  });

  it("Facebook: facebook.com, m.facebook.com, www.facebook.com o fb.com; nada más", () => {
    for (const bueno of [
      "https://www.facebook.com/mi.hotel",
      "https://m.facebook.com/mi-hotel/",
      "https://fb.com/mi.hotel",
      "https://facebook.com/profile.php?id=100012345",
    ])
      expect(valida("FACEBOOK", bueno), bueno).toMatchObject({ ok: true });
    for (const malo of [
      "https://facebook.com.evil.com/mi",
      "https://evil.com/facebook.com/mi",
      "https://facebook.com/",
      "https://facebook.com:443/mi",
      "http://facebook.com/mi",
      "https://web.facebook.com/mi",
    ])
      expect(valida("FACEBOOK", malo), malo).toMatchObject({ ok: false });
  });

  it("Ubicación: Google Maps (maps.app.goo.gl, goo.gl/maps, google.com/maps y maps.google.com) y nada más", () => {
    for (const bueno of [
      "https://maps.app.goo.gl/AbCd1234",
      "https://goo.gl/maps/AbCd1234",
      "https://www.google.com/maps/place/Hotel/@-38.95,-68.06,17z",
      "https://google.com/maps?q=Neuquen",
      "https://maps.google.com/?q=-38.95,-68.06",
    ])
      expect(valida("UBICACION", bueno), bueno).toMatchObject({ ok: true });
    for (const malo of [
      "https://maps.app.goo.gl/ab",
      "https://google.com.evil.com/maps",
      "https://www.google.com/search?q=x",
      "https://evil.com/maps.google.com/",
      "https://maps.google.com.evil.com/x",
      "https://www.google.com/mapsx@evil",
      "http://maps.google.com/?q=1",
      "https://maps.google.com/ q",
    ])
      expect(valida("UBICACION", malo), malo).toMatchObject({ ok: false });
  });

  it("WhatsApp: sólo el número, de 8 a 15 dígitos; se descartan los separadores comunes (espacio, +, paréntesis y guion)", () => {
    expect(valida("WHATSAPP", "+54 9 (299) 123-4567")).toEqual({
      ok: true,
      valor: "5492991234567",
    });
    expect(valida("WHATSAPP", "12345678")).toMatchObject({ ok: true });
    expect(valida("WHATSAPP", "1".repeat(15))).toMatchObject({ ok: true });
    for (const malo of [
      "1234567",
      "1".repeat(16),
      "https://wa.me/5492991234567",
      "54 9 299 abc",
      "+",
      "",
      "5492991234567\n12",
      "1234567８",
    ])
      expect(valida("WHATSAPP", malo), JSON.stringify(malo)).toMatchObject({ ok: false });
  });

  it("el largo máximo se respeta (200 para Instagram y Facebook, 500 para la ubicación)", () => {
    expect(valida("INSTAGRAM", `https://instagram.com/mi?${"a".repeat(100)}`)).toMatchObject({
      ok: true,
    });
    expect(valida("INSTAGRAM", `https://instagram.com/mi?${"a".repeat(101)}`)).toMatchObject({
      ok: false,
    });
    expect(valida("UBICACION", `https://www.google.com/maps/${"a".repeat(255)}`)).toMatchObject({
      ok: true,
    });
    expect(valida("UBICACION", `https://www.google.com/maps/${"a".repeat(256)}`)).toMatchObject({
      ok: false,
    });
  });
});

describe("enlaceDeLaRed", () => {
  it("WhatsApp arma el enlace wa.me con el número; las demás salen como se guardaron", () => {
    expect(enlaceDeLaRed("WHATSAPP", "5492991234567")).toBe("https://wa.me/5492991234567");
    expect(enlaceDeLaRed("INSTAGRAM", "https://instagram.com/mi")).toBe("https://instagram.com/mi");
  });

  it("hay cuatro redes", () => {
    expect([...REDES_DE_CARTA]).toEqual(["INSTAGRAM", "WHATSAPP", "UBICACION", "FACEBOOK"]);
  });
});
