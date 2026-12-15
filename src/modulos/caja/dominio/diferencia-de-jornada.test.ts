import { describe, expect, it } from "vitest";
import { importeATexto } from "../../../primitivas/dinero/importe";
import { fechaCivilDesdeTexto, type FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import {
  armarDiferencia,
  fechaDeEntradaDeLaDiferencia,
  validarLaJornadaCorregida,
} from "./diferencia-de-jornada";
import { huellaDeAjuste, huellaDeDiferenciaDeJornada } from "./idempotencia-de-operacion";
import { decidirAjuste } from "./movimiento";

const fecha = (texto: string): FechaCivil => {
  const f = fechaCivilDesdeTexto(texto);
  if (!f.ok) throw new Error(texto);
  return f.valor;
};
const importe = (monto: string) => ({ moneda: "ARS", monto });

describe("la diferencia de jornada cerrada: importe y motivo (la regla del ajuste, una sola vez)", () => {
  it("con signo, distinto de cero y con motivo: la acepta igual que un ajuste", () => {
    const d = armarDiferencia({ importe: importe("-500.00"), motivo: "  Diferencia   de arqueo " });
    expect(d.ok).toBe(true);
    if (!d.ok) return;
    expect(importeATexto(d.valor.importe)).toBe("-500.00");
    const ajuste = decidirAjuste({
      importe: importe("-500.00"),
      motivo: "  Diferencia   de arqueo ",
      corrigeJornada: null,
      jornadaACorregir: null,
      fechaDeLaSesion: fecha("2026-11-09"),
    });
    expect(ajuste.ok && ajuste.valor.motivo).toBe(d.valor.motivo);
  });

  it.each([
    [importe("0.00"), "Diferencia"],
    [importe("1000000000.00"), "Diferencia"],
    [importe("10.00"), ""],
    [importe("10.00"), "   "],
    [importe("10.00"), null],
  ])("%j con motivo %j se rechaza", (i, motivo) => {
    expect(armarDiferencia({ importe: i, motivo }).ok).toBe(false);
  });
});

describe("la jornada en la que entra (DEC-CAJ-116)", () => {
  it.each(["ABIERTA", "EN_AUDITORIA", "SIN_ACTIVIDAD"] as const)(
    "con hoy %s entra en hoy",
    (estado) => {
      expect(fechaDeEntradaDeLaDiferencia(fecha("2026-11-09"), estado)).toEqual({
        ok: true,
        valor: "2026-11-09",
      });
    },
  );
  it("con hoy CERRADA entra en la siguiente, también en un fin de mes y de año bisiesto", () => {
    expect(fechaDeEntradaDeLaDiferencia(fecha("2026-11-09"), "CERRADA")).toEqual({
      ok: true,
      valor: "2026-11-10",
    });
    expect(fechaDeEntradaDeLaDiferencia(fecha("2028-02-28"), "CERRADA")).toEqual({
      ok: true,
      valor: "2028-02-29",
    });
    expect(fechaDeEntradaDeLaDiferencia(fecha("2026-12-31"), "CERRADA")).toEqual({
      ok: true,
      valor: "2027-01-01",
    });
  });
});

describe("la jornada y la sesión corregidas", () => {
  const base = {
    jornadaCorregida: fecha("2026-10-01"),
    estadoDeLaJornada: "CERRADA" as const,
    fechaDeLaSesionCorregida: fecha("2026-10-01"),
    fechaDeEntrada: fecha("2026-11-09"),
  };
  it("existe, está cerrada, es anterior y la sesión es de esa jornada: pasa", () => {
    expect(validarLaJornadaCorregida(base)).toEqual({ ok: true, valor: null });
  });
  it("la propia jornada de hoy se puede corregir si hoy ya cerró (entra en la siguiente)", () => {
    expect(
      validarLaJornadaCorregida({
        ...base,
        jornadaCorregida: fecha("2026-11-09"),
        fechaDeLaSesionCorregida: fecha("2026-11-09"),
        fechaDeEntrada: fecha("2026-11-10"),
      }),
    ).toEqual({ ok: true, valor: null });
  });
  it.each([
    [{ estadoDeLaJornada: "SIN_ACTIVIDAD" as const }, "JORNADA_A_CORREGIR_NO_ENCONTRADA"],
    [{ estadoDeLaJornada: "ABIERTA" as const }, "JORNADA_A_CORREGIR_NO_CERRADA"],
    [{ estadoDeLaJornada: "EN_AUDITORIA" as const }, "JORNADA_A_CORREGIR_NO_CERRADA"],
    [{ fechaDeEntrada: fecha("2026-10-01") }, "JORNADA_A_CORREGIR_NO_ANTERIOR"],
    [{ fechaDeEntrada: fecha("2026-09-30") }, "JORNADA_A_CORREGIR_NO_ANTERIOR"],
    [{ fechaDeLaSesionCorregida: fecha("2026-10-02") }, "SESION_NO_ENCONTRADA"],
  ])("%j se rechaza con %s", (cambio, error) => {
    expect(validarLaJornadaCorregida({ ...base, ...cambio })).toEqual({ ok: false, error });
  });
});

describe("las huellas", () => {
  const comun = {
    sesionId: "s-1",
    medioDePagoId: "m-1",
    cuentaDeCobroId: null,
    motivo: "Diferencia",
  };
  const monto = (v: string) => {
    const d = armarDiferencia({ importe: importe(v), motivo: "Diferencia" });
    if (!d.ok) throw new Error(v);
    return d.valor.importe;
  };

  it("la diferencia no depende de la fecha en la que entra: la huella es la misma antes y después del cierre de hoy", () => {
    const una = huellaDeDiferenciaDeJornada({
      ...comun,
      jornadaCorregida: fecha("2026-10-01"),
      importe: monto("-5.00"),
    });
    expect(una).toMatch(/^[0-9a-f]{64}$/);
    for (const cambio of [
      { sesionId: "s-2" },
      { medioDePagoId: "m-2" },
      { cuentaDeCobroId: "c-1" },
      { motivo: "Otro" },
      { importe: monto("-6.00") },
      { jornadaCorregida: fecha("2026-10-02") },
    ]) {
      expect(
        huellaDeDiferenciaDeJornada({
          ...comun,
          jornadaCorregida: fecha("2026-10-01"),
          importe: monto("-5.00"),
          ...cambio,
        }),
      ).not.toBe(una);
    }
  });

  it("no se confunde con la huella de un ajuste con los mismos campos", () => {
    const importeDe = monto("-5.00");
    expect(
      huellaDeDiferenciaDeJornada({
        ...comun,
        jornadaCorregida: fecha("2026-10-01"),
        importe: importeDe,
      }),
    ).not.toBe(
      huellaDeAjuste({ ...comun, importe: importeDe, corrigeJornada: fecha("2026-10-01") }),
    );
  });

  it("PARIDAD: la huella de un ajuste sin `corrigeJornada` es exactamente la de antes de PR-CAJ-8 (el campo nulo sigue en su lugar)", () => {
    // Valor calculado con la versión anterior de `huellaDeAjuste` (mismos campos, `corrigeJornada: null` al final).
    const huella = huellaDeAjuste({
      sesionId: "s-1",
      medioDePagoId: "m-1",
      cuentaDeCobroId: null,
      importe: monto("-5.00"),
      motivo: "Diferencia",
      corrigeJornada: null,
    });
    expect(huella).toBe(HUELLA_DE_UN_AJUSTE_ANTES_DE_PR_CAJ_8);
  });
});

/** La huella que `huellaDeAjuste` daba ANTES de PR-CAJ-8 para este ajuste (se fija a mano: si cambia, repetir una clave vieja daría `CLAVE_REUTILIZADA`). */
const HUELLA_DE_UN_AJUSTE_ANTES_DE_PR_CAJ_8 =
  "6a038470147305645fb314b22330f964e8d6de05882e0bb8b606e7880890ad11";
