import { describe, expect, it } from "vitest";
import {
  estadoDeLaCompensacion,
  hayRenglonInvalido,
  importeDelRenglonEsValido,
  nombreDelRenglon,
  pedidoDeAnularCompensacion,
  pedidoDeCompensar,
  renglonesElegidos,
  resultadoDeUnLado,
  sumaDeUnLado,
  type CargoDeLaHoja,
  type HojaDeCompensar,
} from "../../apps/web/ui/plantillas/cuenta-corriente/modelo-de-compensar";
import { valorDelTicket } from "../../apps/web/ui/plantillas/cuenta-corriente/textos-de-cobrar-a-cuenta";
import { textosDeCompensar } from "../../apps/web/ui/plantillas/cuenta-corriente/textos-de-compensar";

/** El modelo de «Compensar cuentas»: nombre de cada renglón, sumas exactas de cada lado, cuándo se puede compensar y los pedidos. Puro, sin React ni servidor. */
const textos = { ...textosDeCompensar(), valorDelTicket };
const cargo = (
  id: string,
  pendiente: string,
  documento: CargoDeLaHoja["documento"] = null,
): CargoDeLaHoja => ({
  cargoId: id,
  fechaDeNegocio: "2026-12-12",
  venceEl: null,
  vencida: false,
  pendiente: { moneda: "ARS", monto: pendiente },
  documento,
});
const HOJA: HojaDeCompensar = {
  parte: { id: "parte-1", nombre: "Distribuidora Ejemplo" },
  aCobrar: [
    cargo("c1", "1000.10", {
      tipo: "FACTURA_DE_VENTA",
      comprobante: "FACTURA_A",
      puntoDeVenta: 3,
      numero: 430,
    }),
    cargo("c2", "500.00", { tipo: "TICKET", numero: 1102, esDelSalon: true }),
  ],
  aPagar: [
    cargo("p1", "700.20", {
      tipo: "FACTURA_DE_COMPRA",
      comprobante: "FACTURA_B",
      puntoDeVenta: 12,
      numero: 9,
    }),
  ],
  compensaciones: [],
};

describe("textos de la pantalla", () => {
  it("son todos cadenas: viajan del servidor al componente de cliente y una función rompe la página", () => {
    for (const [clave, valor] of Object.entries(textosDeCompensar())) {
      expect(typeof valor, clave).toBe("string");
    }
  });
});

describe("nombreDelRenglon", () => {
  it("nombra la factura con su letra, punto de venta de 4 y número de 8", () => {
    expect(nombreDelRenglon(HOJA.aCobrar[0] as CargoDeLaHoja, textos)).toBe(
      "Factura A 0003-00000430 · 12/12/2026",
    );
    expect(nombreDelRenglon(HOJA.aPagar[0] as CargoDeLaHoja, textos)).toBe(
      "Factura B 0012-00000009 · 12/12/2026",
    );
  });
  it("nombra el ticket con su número, canal y fecha", () => {
    expect(nombreDelRenglon(HOJA.aCobrar[1] as CargoDeLaHoja, textos)).toBe(
      "1102 · Salón · 12/12/2026",
    );
    const mostrador = cargo("c3", "1.00", { tipo: "TICKET", numero: 7, esDelSalon: false });
    expect(nombreDelRenglon(mostrador, textos)).toBe("7 · Mostrador · 12/12/2026");
  });
  it("sin documento conocido, la fecha", () => {
    expect(nombreDelRenglon(cargo("c4", "1.00"), textos)).toBe("12/12/2026");
  });
});

describe("importeDelRenglonEsValido", () => {
  const c = cargo("c", "100.00");
  it("acepta hasta lo pendiente, inclusive, y nada más", () => {
    expect(importeDelRenglonEsValido("100.00", c)).toBe(true);
    expect(importeDelRenglonEsValido("99.99", c)).toBe(true);
    expect(importeDelRenglonEsValido("100.01", c)).toBe(false);
  });
  it("rechaza cero, mal formado y vacío", () => {
    expect(importeDelRenglonEsValido("0", c)).toBe(false);
    expect(importeDelRenglonEsValido("0.00", c)).toBe(false);
    expect(importeDelRenglonEsValido("1.234", c)).toBe(false);
    expect(importeDelRenglonEsValido("-1", c)).toBe(false);
    expect(importeDelRenglonEsValido("", c)).toBe(false);
    expect(importeDelRenglonEsValido("1e2", c)).toBe(false);
  });
});

describe("sumas y estado", () => {
  it("suma exacta en centavos (0,1 + 0,2 no da 0,30000000000000004)", () => {
    const hoja: HojaDeCompensar = { ...HOJA, aCobrar: [cargo("a", "1.00"), cargo("b", "1.00")] };
    expect(sumaDeUnLado(hoja.aCobrar, { a: "0.10", b: "0.20" }).unidades).toBe(30n);
    expect(estadoDeLaCompensacion(hoja, { a: "0.10", b: "0.20" }, {}, true).aCobrar).toBe("0.30");
  });
  it("se puede compensar solo con los dos lados iguales, mayores que cero y con permiso", () => {
    const igualados = estadoDeLaCompensacion(HOJA, { c1: "700.20" }, { p1: "700.20" }, true);
    expect(igualados).toMatchObject({ igualados: true, desiguales: false, sePuede: true });
    expect(estadoDeLaCompensacion(HOJA, { c1: "700.20" }, { p1: "700.20" }, false).sePuede).toBe(
      false,
    );
    const desiguales = estadoDeLaCompensacion(HOJA, { c1: "700.20" }, { p1: "700.19" }, true);
    expect(desiguales).toMatchObject({ igualados: false, desiguales: true, sePuede: false });
  });
  it("sin nada escrito no hay aviso ni se puede; con un solo lado escrito, aviso", () => {
    expect(estadoDeLaCompensacion(HOJA, {}, {}, true)).toMatchObject({
      aCobrar: "0.00",
      aPagar: "0.00",
      igualados: false,
      desiguales: false,
      sePuede: false,
    });
    expect(estadoDeLaCompensacion(HOJA, { c1: "10.00" }, {}, true).desiguales).toBe(true);
  });
  it("un renglón pasado de su pendiente no suma y bloquea aunque los lados parezcan iguales", () => {
    // c2 pendiente 500,00: 500,01 no entra; el lado a cobrar suma solo c1 (200,00) y el de pagar 200,00: parecerían iguales.
    const estado = estadoDeLaCompensacion(
      HOJA,
      { c1: "200.00", c2: "500.01" },
      { p1: "200.00" },
      true,
    );
    expect(hayRenglonInvalido(HOJA.aCobrar, { c1: "200.00", c2: "500.01" })).toBe(true);
    expect(estado).toMatchObject({ aCobrar: "200.00", igualados: false, sePuede: false });
  });
});

describe("pedidos", () => {
  it("renglonesElegidos deja solo los escritos, en el orden de la hoja", () => {
    expect(renglonesElegidos(HOJA.aCobrar, { c2: "5.00", c1: "", zzz: "9.00" })).toEqual([
      { cargoId: "c2", monto: "5.00" },
    ]);
  });
  it("pedidoDeCompensar lleva el total exacto, la referencia recortada y los renglones; sin referencia, null", () => {
    expect(
      pedidoDeCompensar(
        HOJA,
        { c1: "700.20" },
        { p1: "700.20" },
        "  Acuerdo Distribuidora Ejemplo  ",
      ),
    ).toEqual({
      parteId: "parte-1",
      monto: "700.20",
      referencia: "Acuerdo Distribuidora Ejemplo",
      aCobrar: [{ cargoId: "c1", monto: "700.20" }],
      aPagar: [{ cargoId: "p1", monto: "700.20" }],
    });
    expect(pedidoDeCompensar(HOJA, { c1: "1.00" }, { p1: "1.00" }, "   ")).toMatchObject({
      referencia: null,
    });
  });
  it("pedidoDeAnularCompensacion lleva el motivo recortado", () => {
    expect(pedidoDeAnularCompensacion(HOJA, "comp-1", " error ")).toEqual({
      parteId: "parte-1",
      compensacionId: "comp-1",
      motivo: "error",
    });
  });
});

describe("resultado de un lado", () => {
  it("saldo actual de lo listado, lo que se compensa y lo que quedaría, con decimales exactos", () => {
    expect(resultadoDeUnLado(HOJA.aCobrar, {})).toEqual({
      actual: "1500.10",
      aCompensar: "0.00",
      despues: "1500.10",
    });
    expect(resultadoDeUnLado(HOJA.aCobrar, { c1: "0.10", c2: "500.00" })).toEqual({
      actual: "1500.10",
      aCompensar: "500.10",
      despues: "1000.00",
    });
  });

  it("un importe de más, cero o mal escrito no suma: el saldo después nunca queda negativo", () => {
    for (const monto of ["1000.11", "0", "-1", "1,5", "abc"]) {
      expect(resultadoDeUnLado(HOJA.aCobrar, { c1: monto }).despues).toBe("1500.10");
    }
    expect(resultadoDeUnLado([], {})).toEqual({
      actual: "0.00",
      aCompensar: "0.00",
      despues: "0.00",
    });
  });
});
