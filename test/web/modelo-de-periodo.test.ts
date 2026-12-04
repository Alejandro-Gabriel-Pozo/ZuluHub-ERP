import { describe, expect, it } from "vitest";
import {
  conElPeriodoElegido,
  conLaFechaDelComprobante,
  hayAvisoDePeriodoTardio,
  periodoParaElServidor,
  periodoSugeridoDeLaCompra,
} from "../../apps/web/ui/plantillas/compras/modelo-de-periodo";

const HOY = "2026-12-04";

describe("periodoSugeridoDeLaCompra", () => {
  it("fecha de un mes anterior: el mes actual; hace trece meses: también", () => {
    expect(periodoSugeridoDeLaCompra("2026-11-30", HOY)).toBe("2026-12-01");
    expect(periodoSugeridoDeLaCompra("2026-10-10", HOY)).toBe("2026-12-01");
    expect(periodoSugeridoDeLaCompra("2025-11-10", HOY)).toBe("2026-12-01");
  });

  it("fecha del mes actual, o de uno posterior: vacío", () => {
    expect(periodoSugeridoDeLaCompra("2026-12-01", HOY)).toBe("");
    expect(periodoSugeridoDeLaCompra("2026-12-31", HOY)).toBe("");
    expect(periodoSugeridoDeLaCompra("2027-01-05", HOY)).toBe("");
  });

  it("cruce de año: una fecha de diciembre con «hoy» en enero sugiere enero", () => {
    expect(periodoSugeridoDeLaCompra("2026-12-31", "2027-01-02")).toBe("2027-01-01");
  });

  it("borde de mes: el último día del mes anterior sugiere; el primero del actual no", () => {
    expect(periodoSugeridoDeLaCompra("2026-11-30", "2026-12-01")).toBe("2026-12-01");
    expect(periodoSugeridoDeLaCompra("2026-12-01", "2026-12-01")).toBe("");
  });

  it("sin fecha completa (el campo vacío o a medio escribir) o con un «hoy» inválido no sugiere nada", () => {
    for (const fecha of ["", "2026-11", "2026-11-3", "noviembre"]) {
      expect(periodoSugeridoDeLaCompra(fecha, HOY)).toBe("");
    }
    expect(periodoSugeridoDeLaCompra("2026-11-10", "")).toBe("");
    // lo que tiene la forma de una fecha pero con algo de más al principio o al final tampoco es una fecha
    expect(periodoSugeridoDeLaCompra("2026-11-10x", HOY)).toBe("");
    expect(periodoSugeridoDeLaCompra("x2026-11-10", HOY)).toBe("");
    expect(periodoSugeridoDeLaCompra("2026-11-10", "2026-12-04x")).toBe("");
    expect(periodoSugeridoDeLaCompra("2026-11-10", "x2026-12-04")).toBe("");
  });
});

describe("hayAvisoDePeriodoTardio", () => {
  it("hay aviso solo cuando la fecha es de un mes anterior al actual", () => {
    expect(hayAvisoDePeriodoTardio("2026-11-30", HOY)).toBe(true);
    expect(hayAvisoDePeriodoTardio("2026-12-01", HOY)).toBe(false);
    expect(hayAvisoDePeriodoTardio("", HOY)).toBe(false);
  });
});

describe("el período acompaña a la fecha mientras la persona no lo toque", () => {
  const vacio = { fecha: "", periodo: "", periodoTocado: false };

  it("mes anterior ⇒ mes actual; vuelta al mes actual ⇒ vacío", () => {
    const tarde = conLaFechaDelComprobante(vacio, "2026-10-10", HOY);
    expect(tarde).toEqual({ fecha: "2026-10-10", periodo: "2026-12-01", periodoTocado: false });
    const alDia = conLaFechaDelComprobante(tarde, "2026-12-02", HOY);
    expect(alDia).toEqual({ fecha: "2026-12-02", periodo: "", periodoTocado: false });
  });

  it("tocado a mano, un cambio de fecha no lo pisa (ni si lo dejó vacío)", () => {
    const elegido = conElPeriodoElegido(
      conLaFechaDelComprobante(vacio, "2026-10-10", HOY),
      "2026-11-01",
    );
    expect(elegido).toEqual({ fecha: "2026-10-10", periodo: "2026-11-01", periodoTocado: true });
    expect(conLaFechaDelComprobante(elegido, "2026-09-01", HOY)).toEqual({
      fecha: "2026-09-01",
      periodo: "2026-11-01",
      periodoTocado: true,
    });
    const enBlanco = conElPeriodoElegido(elegido, "");
    expect(conLaFechaDelComprobante(enBlanco, "2026-08-01", HOY).periodo).toBe("");
  });

  it("no toca el resto de lo escrito", () => {
    const escrito = { ...vacio, numero: "123" };
    expect(conLaFechaDelComprobante(escrito, "2026-10-10", HOY).numero).toBe("123");
    expect(conElPeriodoElegido(escrito, "2026-11-01").numero).toBe("123");
  });
});

describe("periodoParaElServidor", () => {
  it("manda solo el mes (AAAA-MM); vacío es «no hay»", () => {
    expect(periodoParaElServidor("2026-12-01")).toBe("2026-12");
    expect(periodoParaElServidor("2026-12-17")).toBe("2026-12");
    expect(periodoParaElServidor("")).toBeNull();
  });
});
