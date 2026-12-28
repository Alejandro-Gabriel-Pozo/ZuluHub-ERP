import { describe, expect, it } from "vitest";
import { digitoVerificadorDeBloque } from "../../../primitivas/banco/cbu";
import * as c from "./cuenta-bancaria";

const bloque = (digitos: string) => `${digitos}${String(digitoVerificadorDeBloque(digitos))}`;
const CBU = `${bloque("0000001")}${bloque("0000000000001")}`;
const ENTRADA: c.EntradaDeDatosDeCuenta = {
  titular: "Distribuidora SA",
  cuitDelTitular: " 20-12345678-6 ",
  banco: "Banco del Ejemplo",
  cbu: CBU,
};
const error = (cambios: Partial<c.EntradaDeDatosDeCuenta>) => {
  const r = c.leerDatosDeCuenta({ ...ENTRADA, ...cambios });
  return r.ok ? "ok" : r.error;
};

describe("los datos de la cuenta", () => {
  it("se leen limpios; el alias vacío o en blanco es sin alias", () => {
    const esperado = {
      titular: "Distribuidora SA",
      cuitDelTitular: "20123456786",
      banco: "Banco del Ejemplo",
      cbu: CBU,
      alias: null,
    };
    expect(c.leerDatosDeCuenta(ENTRADA)).toEqual({ ok: true, valor: esperado });
    expect(c.leerDatosDeCuenta({ ...ENTRADA, alias: "   " })).toEqual({
      ok: true,
      valor: esperado,
    });
    expect(c.leerDatosDeCuenta({ ...ENTRADA, alias: " sur.pagos " })).toEqual({
      ok: true,
      valor: { ...esperado, alias: "sur.pagos" },
    });
  });

  it("cada dato que se puede corregir dice cuál es", () => {
    expect(error({ cbu: "123" })).toBe("CBU_INVALIDO");
    expect(error({ titular: " " })).toBe("CUENTA_INVALIDA");
    expect(error({ banco: "" })).toBe("CUENTA_INVALIDA");
    expect(error({ cuitDelTitular: "20-11111111-1" })).toBe("CUIT_DEL_TITULAR_INVALIDO");
    expect(error({ alias: "año" })).toBe("ALIAS_INVALIDO");
  });

  it("titular y banco tienen tope; un titular sin letras vale", () => {
    expect(error({ titular: "a".repeat(c.LARGO_MAXIMO_DEL_TITULAR) })).toBe("ok");
    expect(error({ titular: "a".repeat(c.LARGO_MAXIMO_DEL_TITULAR + 1) })).toBe("CUENTA_INVALIDA");
    expect(error({ banco: "a".repeat(c.LARGO_MAXIMO_DEL_BANCO) })).toBe("ok");
    expect(error({ banco: "a".repeat(c.LARGO_MAXIMO_DEL_BANCO + 1) })).toBe("CUENTA_INVALIDA");
    expect(c.textoObligatorio("123", 10)).toBe("123");
  });

  it("los topes y las listas cerradas son estos", () => {
    expect([
      c.LARGO_MAXIMO_DEL_TITULAR,
      c.LARGO_MAXIMO_DEL_BANCO,
      c.LARGO_MAXIMO_DE_QUIEN_AVISO,
      c.LARGO_MAXIMO_DEL_PROBLEMA,
      c.LARGO_MAXIMO_DEL_DETALLE_DEL_ORIGEN,
      c.DIAS_DE_CONTACTO_RECIEN_CAMBIADO,
    ]).toEqual([140, 80, 80, 500, 120, 30]);
    expect(c.COMO_SE_HABLO).toEqual(["TELEFONO", "WHATSAPP", "EN_PERSONA", "OTRO"]);
    expect(c.ORIGENES_DEL_CONTACTO).toEqual(["FACTURA", "WEB", "EN_PERSONA", "OTRO"]);
  });

  it("es la misma cuenta solo si coincide todo", () => {
    const a: c.DatosDeCuenta = {
      titular: "t",
      cuitDelTitular: "1",
      banco: "b",
      cbu: CBU,
      alias: null,
    };
    expect(c.sonLaMismaCuenta(a, { ...a })).toBe(true);
    for (const cambio of [
      { titular: "x" },
      { cuitDelTitular: "2" },
      { banco: "x" },
      { cbu: "x" },
      { alias: "alias.nuevo" },
    ]) {
      expect(c.sonLaMismaCuenta(a, { ...a, ...cambio })).toBe(false);
    }
  });
});

describe("estado de la cuenta y si el número puede salir en un mail", () => {
  it("el problema gana a la confirmación", () => {
    expect(c.estadoDeLaCuenta(null)).toBe("SIN_CUENTA");
    expect(c.estadoDeLaCuenta({ confirmada: false, conProblema: false })).toBe("SIN_CONFIRMAR");
    expect(c.estadoDeLaCuenta({ confirmada: true, conProblema: false })).toBe("CONFIRMADA");
    expect(c.estadoDeLaCuenta({ confirmada: true, conProblema: true })).toBe("CON_PROBLEMA");
    expect(c.estadoDeLaCuenta({ confirmada: false, conProblema: true })).toBe("CON_PROBLEMA");
  });

  it("sale solo confirmada y sin problema", () => {
    expect(c.puedeSalirEnElMail({ confirmacion: {}, problema: null })).toBe(true);
    expect(c.puedeSalirEnElMail({ confirmacion: null, problema: null })).toBe(false);
    expect(c.puedeSalirEnElMail({ confirmacion: {}, problema: {} })).toBe(false);
    expect(c.puedeSalirEnElMail({ confirmacion: null, problema: {} })).toBe(false);
  });
});

describe("con qué contacto se puede confirmar", () => {
  const sinCambio: c.ContactoDeLaFicha = {
    actual: "nuevo@x.test",
    cambiado: false,
    por: [],
    anterior: "viejo@x.test",
  };
  const cambiado: c.ContactoDeLaFicha = { ...sinCambio, cambiado: true, por: ["ana"] };

  it("sin cambios, solo el actual, lo confirme quien lo confirme", () => {
    expect(c.contactoParaConfirmar(sinCambio, "nuevo@x.test", "ana")).toEqual({ anterior: false });
    expect(c.contactoParaConfirmar(sinCambio, "viejo@x.test", "ana")).toBeNull();
    expect(c.contactoParaConfirmar({ ...sinCambio, por: ["ana"] }, "nuevo@x.test", "ana")).toEqual({
      anterior: false,
    });
  });

  it("recién cambiado: el anterior vale para todos; el actual no para quien lo cambió", () => {
    expect(c.contactoParaConfirmar(cambiado, "viejo@x.test", "ana")).toEqual({ anterior: true });
    expect(c.contactoParaConfirmar(cambiado, "nuevo@x.test", "ana")).toBe("BLOQUEADO");
    expect(c.contactoParaConfirmar(cambiado, "nuevo@x.test", "beto")).toEqual({ anterior: false });
    expect(c.contactoParaConfirmar(cambiado, "otro@x.test", "beto")).toBeNull();
  });

  it("sin anterior guardado o sin contacto actual", () => {
    const sinAnterior = { ...cambiado, anterior: null };
    expect(c.contactoParaConfirmar(sinAnterior, "viejo@x.test", "beto")).toBeNull();
    expect(c.contactoParaConfirmar({ ...sinAnterior, actual: null }, "", "beto")).toBeNull();
    expect(c.contactoParaConfirmar({ ...cambiado, actual: null }, "viejo@x.test", "ana")).toEqual({
      anterior: true,
    });
  });
});
