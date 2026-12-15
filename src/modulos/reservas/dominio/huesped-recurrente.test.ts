import { describe, expect, it } from "vitest";
import { claveDeTelefono, hayAlgunaSenal, senalesDelHuesped } from "./huesped-recurrente";

/**
 * Las reglas del aviso «Este huésped ya se alojó antes» (DEC-RES-045): el teléfono se compara por sus dígitos y por los últimos 10 (con menos de 8 no cuenta); el documento, en su forma canónica;
 * el correo, recortado y en minúsculas; lo inválido no cuenta y no da error. Previene: que «+54 9 299 412-3456» y «299 4123456» se tomen por distintos, o que un número corto o un correo roto reconozca a cualquiera.
 */
describe("claveDeTelefono", () => {
  it.each([
    ["+54 9 299 412-3456", "2994123456"],
    ["299 4123456", "2994123456"],
    ["(0299) 412-3456", "2994123456"],
    ["4123456 8", "41234568"],
    ["  299.412.3456  ", "2994123456"],
  ])("«%s» → «%s»", (texto, clave) => {
    expect(claveDeTelefono(texto)).toBe(clave);
  });

  it("con menos de 8 dígitos no cuenta; con 8 sí", () => {
    expect(claveDeTelefono("4123456")).toBeNull();
    expect(claveDeTelefono("412-3456")).toBeNull();
    expect(claveDeTelefono("41234567")).toBe("41234567");
  });

  it("vacío, en blanco, solo letras, con salto de línea o que no es texto: no cuenta", () => {
    for (const valor of ["", "   ", "abcdefghij", "299\n4123456", undefined, null, 2994123456]) {
      expect(claveDeTelefono(valor), String(valor)).toBeNull();
    }
  });

  it("los dígitos de más del prefijo no separan el mismo número", () => {
    expect(claveDeTelefono("+54 9 299 412-3456")).toBe(claveDeTelefono("2994123456"));
    expect(claveDeTelefono("2994123457")).not.toBe(claveDeTelefono("2994123456"));
  });
});

describe("senalesDelHuesped", () => {
  it("devuelve cada señal válida en su forma guardada", () => {
    const s = senalesDelHuesped({
      documentoTipo: "DNI",
      documentoNumero: "30.123.456",
      telefono: "+54 9 299 412-3456",
      email: "  Ana@Ejemplo.COM ",
    });
    expect(s).toEqual({
      documento: { tipo: "DNI", numero: "30123456" },
      telefono: "2994123456",
      email: "ana@ejemplo.com",
    });
    expect(hayAlgunaSenal(s)).toBe(true);
  });

  it("lo inválido no cuenta y no da error; el nombre no es una señal", () => {
    const s = senalesDelHuesped({
      documentoTipo: "DNI",
      documentoNumero: "abc",
      telefono: "123",
      email: "sin-arroba",
      titular: "Pérez, Ana",
    } as never);
    expect(s).toEqual({ documento: null, telefono: null, email: null });
    expect(hayAlgunaSenal(s)).toBe(false);
  });

  it("el documento va completo o no cuenta; sin nada, ninguna señal", () => {
    expect(senalesDelHuesped({ documentoTipo: "DNI" }).documento).toBeNull();
    expect(senalesDelHuesped({ documentoNumero: "30123456" }).documento).toBeNull();
    expect(hayAlgunaSenal(senalesDelHuesped({}))).toBe(false);
  });

  it("alcanza con una sola señal", () => {
    expect(hayAlgunaSenal(senalesDelHuesped({ email: "a@b" }))).toBe(true);
    expect(hayAlgunaSenal(senalesDelHuesped({ telefono: "299 4123456" }))).toBe(true);
    expect(
      hayAlgunaSenal(senalesDelHuesped({ documentoTipo: "DNI", documentoNumero: "30123456" })),
    ).toBe(true);
  });
});
