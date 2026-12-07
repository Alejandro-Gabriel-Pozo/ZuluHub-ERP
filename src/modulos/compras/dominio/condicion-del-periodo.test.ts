import { describe, expect, it } from "vitest";
import {
  evaluarCondicionDelPeriodo,
  finDelDiaEnArgentina,
  fechaParaMostrarEnArgentina,
  finDelMesEnArgentina,
  leerMotivoDeCondicion,
  periodoDeImputacion,
  resolverElControl,
} from "./condicion-del-periodo";

describe("el fin del día y del mes en hora de Argentina (UTC-3)", () => {
  it("el fin del día 31/03 es 23:59:59.999 de Argentina, que es 02:59:59.999 UTC del 01/04", () => {
    expect(finDelDiaEnArgentina("2026-03-31").toISOString()).toBe("2026-04-01T02:59:59.999Z");
  });
  it("el fin del día es un milisegundo antes del inicio del siguiente (03:00 UTC)", () => {
    expect(finDelDiaEnArgentina("2026-01-15").getTime() + 1).toBe(
      Date.parse("2026-01-16T03:00:00.000Z"),
    );
  });
  it("el fin del mes de cualquier día del mes y del primero es el mismo; febrero y diciembre cierran bien", () => {
    expect(finDelMesEnArgentina("2026-03-10").toISOString()).toBe("2026-04-01T02:59:59.999Z");
    expect(finDelMesEnArgentina("2026-03-01").toISOString()).toBe("2026-04-01T02:59:59.999Z");
    expect(finDelMesEnArgentina("2026-02-01").toISOString()).toBe("2026-03-01T02:59:59.999Z");
    expect(finDelMesEnArgentina("2026-12-31").toISOString()).toBe("2027-01-01T02:59:59.999Z");
  });
  it("un año bisiesto: el fin de febrero de 2028 es el 29", () => {
    expect(finDelMesEnArgentina("2028-02-10").toISOString()).toBe("2028-03-01T02:59:59.999Z");
  });
});

describe("la fecha para mostrar en hora de Argentina (dd/mm/aaaa)", () => {
  it("el inicio del día argentino (03:00 UTC) es ese día", () => {
    expect(fechaParaMostrarEnArgentina(new Date("2026-03-01T03:00:00Z"))).toBe("01/03/2026");
  });

  it("un milisegundo antes (02:59:59.999 UTC) todavía es el día anterior", () => {
    expect(fechaParaMostrarEnArgentina(new Date("2026-03-01T02:59:59.999Z"))).toBe("28/02/2026");
  });

  it("cruza el año y completa con ceros", () => {
    expect(fechaParaMostrarEnArgentina(new Date("2026-01-01T02:59:59.999Z"))).toBe("31/12/2025");
    expect(fechaParaMostrarEnArgentina(new Date("2026-01-05T15:00:00Z"))).toBe("05/01/2026");
  });
});

describe("el período de imputación", () => {
  it("el elegido manda; sin él, el mes de la fecha", () => {
    expect(periodoDeImputacion("2026-01-20", "2026-04-01")).toBe("2026-04-01");
    expect(periodoDeImputacion("2026-01-20", null)).toBe("2026-01-01");
  });
});

describe("evaluarCondicionDelPeriodo", () => {
  it("iguales y determinadas: IGUAL", () => {
    expect(evaluarCondicionDelPeriodo("RESPONSABLE_INSCRIPTO", "RESPONSABLE_INSCRIPTO")).toBe(
      "IGUAL",
    );
  });
  it("distintas: DISTINTA", () => {
    expect(evaluarCondicionDelPeriodo("RESPONSABLE_INSCRIPTO", "MONOTRIBUTO")).toBe("DISTINTA");
    expect(evaluarCondicionDelPeriodo("EXENTO", "MONOTRIBUTO")).toBe("DISTINTA");
  });
  it("la del período indeterminable falla cerrado: DISTINTA", () => {
    expect(evaluarCondicionDelPeriodo("RESPONSABLE_INSCRIPTO", null)).toBe("DISTINTA");
  });
  it("la de la fecha indeterminable nunca es IGUAL, ni siquiera contra otra indeterminable", () => {
    expect(evaluarCondicionDelPeriodo(null, null)).toBe("DISTINTA");
    expect(evaluarCondicionDelPeriodo(null, "EXENTO")).toBe("DISTINTA");
  });
});

describe("leerMotivoDeCondicion", () => {
  it("ausente, nulo o vacío es «no vino»", () => {
    expect(leerMotivoDeCondicion(undefined)).toBeNull();
    expect(leerMotivoDeCondicion(null)).toBeNull();
    expect(leerMotivoDeCondicion("")).toBeNull();
  });
  it("un motivo válido se devuelve recortado", () => {
    expect(leerMotivoDeCondicion("  Pasó a monotributo en marzo  ")).toBe(
      "Pasó a monotributo en marzo",
    );
  });
  it("lo que no es un motivo válido es inválido", () => {
    expect(leerMotivoDeCondicion("   ")).toBeUndefined();
    expect(leerMotivoDeCondicion("1234")).toBeUndefined();
    expect(leerMotivoDeCondicion("dos\nlíneas")).toBeUndefined();
    expect(leerMotivoDeCondicion("a".repeat(501))).toBeUndefined();
    expect(leerMotivoDeCondicion(7)).toBeUndefined();
    expect(leerMotivoDeCondicion({})).toBeUndefined();
  });
  it("500 caracteres entran", () => {
    expect(leerMotivoDeCondicion("a".repeat(500))).toBe("a".repeat(500));
  });
});

describe("resolverElControl", () => {
  it("con diferencia y sin motivo se rechaza", () => {
    expect(resolverElControl("DISTINTA", null)).toEqual({
      ok: false,
      error: "MOTIVO_DE_CONDICION_REQUERIDO",
    });
  });
  it("con diferencia y con motivo se guarda el motivo", () => {
    expect(resolverElControl("DISTINTA", "Cambió de condición")).toEqual({
      ok: true,
      valor: "Cambió de condición",
    });
  });
  it("sin diferencia y sin motivo no se guarda nada", () => {
    expect(resolverElControl("IGUAL", null)).toEqual({ ok: true, valor: null });
  });
  it("sin diferencia y con motivo se rechaza (sin motivos de adorno)", () => {
    expect(resolverElControl("IGUAL", "Porque sí")).toEqual({
      ok: false,
      error: "MOTIVO_DE_CONDICION_NO_CORRESPONDE",
    });
  });
});
