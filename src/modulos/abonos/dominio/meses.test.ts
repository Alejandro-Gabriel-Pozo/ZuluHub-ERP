import { describe, expect, it } from "vitest";
import type { FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import type { MesCalendario } from "../../../primitivas/tiempo/mes-calendario";
import {
  cobraElMes,
  mesDe,
  puedeEmpezarEn,
  ultimoMesAlDarDeBaja,
  vencimientoDeLaCuota,
} from "./meses";

/** Los meses de un abono (DEC-RES-193). Previene: cobrar un mes de más o de menos en el corte de mes o de año. */
const mes = (m: string) => m as MesCalendario;
const dia = (f: string) => f as FechaCivil;

describe("qué meses cobra un abono", () => {
  it("desde el mes del alta, sin fin", () => {
    const abono = { desdeMes: mes("2027-03"), hastaMes: null };
    expect(["2027-02", "2027-03", "2028-01"].map((m) => cobraElMes(abono, mes(m)))).toEqual([
      false,
      true,
      true,
    ]);
  });

  it("con baja, cobra hasta el último mes inclusive", () => {
    const abono = { desdeMes: mes("2027-03"), hastaMes: mes("2027-04") };
    expect(["2027-04", "2027-05"].map((m) => cobraElMes(abono, mes(m)))).toEqual([true, false]);
  });

  it("el mes sale de la fecha de Argentina: el último día es todavía ese mes", () => {
    expect(mesDe(dia("2027-12-31"))).toEqual({ ok: true, valor: "2027-12" });
    expect(mesDe(dia("2028-01-01"))).toEqual({ ok: true, valor: "2028-01" });
    expect(mesDe(dia("x")).ok).toBe(false);
  });

  it("la baja corta desde el mes siguiente", () => {
    expect(ultimoMesAlDarDeBaja(mes("2027-03"), dia("2027-05-01"))).toEqual({
      ok: true,
      valor: "2027-05",
    });
    expect(ultimoMesAlDarDeBaja(mes("2027-03"), dia("2027-03-31"))).toEqual({
      ok: true,
      valor: "2027-03",
    });
  });

  it("un abono que todavía no empezó no cobra ninguno", () => {
    const r = ultimoMesAlDarDeBaja(mes("2027-01"), dia("2026-11-15"));
    expect(r).toEqual({ ok: true, valor: "2026-12" });
    expect(cobraElMes({ desdeMes: mes("2027-01"), hastaMes: mes("2026-12") }, mes("2027-01"))).toBe(
      false,
    );
  });

  it("una fecha que no es fecha no da de baja", () => {
    expect(ultimoMesAlDarDeBaja(mes("2027-01"), dia("x")).ok).toBe(false);
  });

  it("vence el 10 del mes", () => {
    expect(vencimientoDeLaCuota(mes("2027-02"))).toBe("2027-02-10");
  });
});

describe("desde qué mes se puede empezar", () => {
  const hoy = "2027-01-31" as Parameters<typeof puedeEmpezarEn>[1];
  it.each([
    ["2026-12", false],
    ["2027-01", true],
    ["2027-02", true],
    ["2028-01", true],
    ["2028-02", false],
  ])("cargando el 31/01/2027, %s → %s", (mes, puede) => {
    expect(puedeEmpezarEn(mes as Parameters<typeof puedeEmpezarEn>[0], hoy)).toBe(puede);
  });
});
