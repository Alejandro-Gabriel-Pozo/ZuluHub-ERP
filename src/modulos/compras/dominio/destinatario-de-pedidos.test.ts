import { describe, expect, it } from "vitest";
import { direccionDeDestinatarioDesdeTexto } from "./destinatario-de-pedidos";

const valor = (texto: string) => {
  const r = direccionDeDestinatarioDesdeTexto(texto);
  return r.ok ? r.valor : r.error;
};

describe("la dirección a la que se piden los pagos", () => {
  it("normaliza: recorta y pasa a minúsculas", () => {
    expect(valor("  Administracion@Hotel.COM ")).toBe("administracion@hotel.com");
  });

  it("acepta las direcciones simples", () => {
    expect(valor("a@b")).toBe("a@b");
    expect(valor("centro@hotel.com")).toBe("centro@hotel.com");
  });

  it("rechaza lo que la primitiva de contacto rechaza", () => {
    for (const texto of [
      "",
      "centro",
      "@hotel.com",
      "centro@",
      "cen tro@hotel.com",
      "a@b\u0007c",
    ]) {
      expect(valor(texto), `«${texto}»`).toBe("DIRECCION_INVALIDA");
    }
  });

  it("rechaza fuera del ASCII imprimible aunque la primitiva lo acepte (ñ, acentos): error controlado, no un 23514", () => {
    for (const texto of [
      "ñandú@hotel.com",
      "administración@hotel.com",
      "a@hötel.com",
      "a@b\u00A0c",
    ]) {
      expect(valor(texto), `«${texto}»`).toBe("DIRECCION_INVALIDA");
    }
  });

  it("el largo: 254 caracteres pasa y 255 no", () => {
    const de = (largo: number) => `${"a".repeat(largo - 4)}@b.c`;
    expect(valor(de(254))).toBe(de(254));
    expect(valor(de(255))).toBe("DIRECCION_INVALIDA");
  });
});
