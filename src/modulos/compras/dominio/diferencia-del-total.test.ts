import { describe, expect, it } from "vitest";
import type { AlicuotaDeCompra } from "./comprobante";
import {
  evaluarDiferenciaDelTotal,
  leerMotivoDeLaDiferencia,
  resolverLaDiferencia,
} from "./diferencia-del-total";

/**
 * El tope de la diferencia entre el total del papel y el calculado (COM-02): $ 1 por cada alícuota distinta (mínimo $ 1). Los bordes exactos, el signo (papel mayor y papel menor), las alícuotas que cuentan y la decisión del motivo.
 */
const alicuotas = (...a: AlicuotaDeCompra[]) =>
  a.map((alicuota) => ({ alicuota, neto: "100.00", iva: "0.00" }));
const caso = (calculado: string, papel: string, ...a: AlicuotaDeCompra[]) =>
  evaluarDiferenciaDelTotal({
    totalCalculado: calculado,
    totalSegunFactura: papel,
    importesPorAlicuota: alicuotas(...a),
  });

describe("evaluarDiferenciaDelTotal: con una alícuota (tope $ 1,00)", () => {
  it("diferencia 0 y 1 centavo: IGUAL (como hoy, sin aviso)", () => {
    expect(caso("121.00", "121.00", "21").estado).toBe("IGUAL");
    expect(caso("121.00", "121.01", "21").estado).toBe("IGUAL");
    expect(caso("121.00", "120.99", "21").estado).toBe("IGUAL");
  });
  it("2 centavos: REDONDEO", () => {
    expect(caso("121.00", "121.02", "21").estado).toBe("REDONDEO");
    expect(caso("121.00", "120.98", "21").estado).toBe("REDONDEO");
  });
  it("justo en el tope ($ 1,00): REDONDEO; un centavo más: FUERA_DEL_TOPE", () => {
    expect(caso("121.00", "122.00", "21").estado).toBe("REDONDEO");
    expect(caso("121.00", "120.00", "21").estado).toBe("REDONDEO");
    expect(caso("121.00", "122.01", "21").estado).toBe("FUERA_DEL_TOPE");
    expect(caso("121.00", "119.99", "21").estado).toBe("FUERA_DEL_TOPE");
  });
  it("devuelve la diferencia en valor absoluto y el tope, en pesos", () => {
    expect(caso("121.00", "118.50", "21")).toEqual({
      estado: "FUERA_DEL_TOPE",
      diferencia: "2.50",
      tope: "1.00",
    });
    expect(caso("121.00", "123.50", "21")).toMatchObject({ diferencia: "2.50" });
  });
});

describe("evaluarDiferenciaDelTotal: el tope sube con las alícuotas distintas", () => {
  it("dos alícuotas: tope $ 2,00 (borde 2,00 y 2,01)", () => {
    expect(caso("300.00", "302.00", "21", "10.5")).toMatchObject({
      estado: "REDONDEO",
      tope: "2.00",
    });
    expect(caso("300.00", "302.01", "21", "10.5").estado).toBe("FUERA_DEL_TOPE");
    expect(caso("300.00", "297.99", "21", "10.5").estado).toBe("FUERA_DEL_TOPE");
  });
  it("tres alícuotas más un exento y un no gravado: cuentan las cinco (tope $ 5,00)", () => {
    const cinco = ["21", "10.5", "27", "EXENTO", "NO_GRAVADO"] as const;
    expect(caso("500.00", "505.00", ...cinco)).toMatchObject({ estado: "REDONDEO", tope: "5.00" });
    expect(caso("500.00", "505.01", ...cinco).estado).toBe("FUERA_DEL_TOPE");
  });
  it("la misma alícuota repetida cuenta una sola vez", () => {
    expect(caso("300.00", "302.00", "21", "21", "21")).toMatchObject({
      estado: "FUERA_DEL_TOPE",
      tope: "1.00",
    });
  });
  it("sin alícuotas (una B o C, o sin gravadas): una sola, tope $ 1,00", () => {
    expect(caso("100.00", "101.00")).toMatchObject({ estado: "REDONDEO", tope: "1.00" });
    expect(caso("100.00", "101.01").estado).toBe("FUERA_DEL_TOPE");
  });
});

describe("evaluarDiferenciaDelTotal: dato roto", () => {
  it("un total que no es un importe falla en voz alta", () => {
    const mensaje = "el comprobante calculado trae un total que no es un importe";
    expect(() => caso("x", "100.00", "21")).toThrow(mensaje);
    expect(() => caso("100.00", "1e3", "21")).toThrow(mensaje);
    expect(() => caso("x", "y", "21")).toThrow(mensaje);
  });
});

describe("leerMotivoDeLaDiferencia", () => {
  it("es el mismo lector que los demás motivos", () => {
    expect(leerMotivoDeLaDiferencia(undefined)).toBeNull();
    expect(leerMotivoDeLaDiferencia("  El papel está mal sumado  ")).toBe(
      "El papel está mal sumado",
    );
    expect(leerMotivoDeLaDiferencia("   ")).toBeUndefined();
  });
});

describe("resolverLaDiferencia", () => {
  const con = (estado: "IGUAL" | "REDONDEO" | "FUERA_DEL_TOPE") => ({
    estado,
    diferencia: "0.00",
    tope: "1.00",
  });
  it("fuera del tope, sin motivo y sin confirmar ESE importe: avisa con la diferencia; confirmado, pasa sin motivo (DEC-COM-274)", () => {
    const aviso = {
      ok: false,
      error: { error: "DIFERENCIA_DEL_TOTAL_SIN_CONFIRMAR", importe: "0.00" },
    };
    expect(resolverLaDiferencia(con("FUERA_DEL_TOPE"), null)).toEqual(aviso);
    expect(resolverLaDiferencia(con("FUERA_DEL_TOPE"), null, "9.00")).toEqual(aviso);
    expect(resolverLaDiferencia(con("FUERA_DEL_TOPE"), null, "0.00")).toEqual({
      ok: true,
      valor: null,
    });
  });
  it("fuera del tope y con motivo: se guarda el motivo", () => {
    expect(resolverLaDiferencia(con("FUERA_DEL_TOPE"), "Error del proveedor")).toEqual({
      ok: true,
      valor: "Error del proveedor",
    });
  });
  it("igual o redondeo y sin motivo: no se guarda nada", () => {
    for (const estado of ["IGUAL", "REDONDEO"] as const) {
      expect(resolverLaDiferencia(con(estado), null)).toEqual({ ok: true, valor: null });
    }
  });
  it("igual o redondeo y con motivo: se rechaza (sin motivos de adorno)", () => {
    for (const estado of ["IGUAL", "REDONDEO"] as const) {
      expect(resolverLaDiferencia(con(estado), "De adorno")).toEqual({
        ok: false,
        error: "MOTIVO_DE_DIFERENCIA_NO_CORRESPONDE",
      });
    }
  });
});
