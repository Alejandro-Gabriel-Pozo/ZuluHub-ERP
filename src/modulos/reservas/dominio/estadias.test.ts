import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import {
  documentoDelTitular,
  ESTADIA_ANONIMIZADA_TEXTO,
  esEstadoDeEstadia,
  ESTADOS_DE_ESTADIA,
  estaAbierta,
  admitePrecioNuevo,
  importePactadoDeLaEstadia,
  importeSueltoEnCero,
  MAXIMO_DE_NOCHES_DE_UNA_ESTADIA,
  nochesDeLaEstadia,
  personasDeLaEstadia,
  puedeMarcarNoShow,
  puedeRegistrarEntrada,
  salidaAcortada,
  transicionPermitida,
} from "./estadias";

const f = (t: string) => t as FechaCivil;

describe("noches de una estadía", () => {
  it("[entrada, salida): cuenta las noches y admite fechas pasadas", () => {
    expect(nochesDeLaEstadia("2026-12-20", "2026-12-23")).toEqual({
      ok: true,
      valor: { entrada: "2026-12-20", salida: "2026-12-23", noches: 3 },
    });
    expect(nochesDeLaEstadia("2025-01-01", "2025-01-02")).toMatchObject({ ok: true });
  });
  it("al menos una noche y hasta el máximo; fechas del módulo", () => {
    expect(nochesDeLaEstadia("2026-12-20", "2026-12-20")).toEqual({
      ok: false,
      error: "RANGO_DE_NOCHES_INVALIDO",
    });
    expect(nochesDeLaEstadia("2026-12-23", "2026-12-20").ok).toBe(false);
    expect(nochesDeLaEstadia("2026-01-01", "2027-01-02")).toMatchObject({
      ok: true,
      valor: { noches: MAXIMO_DE_NOCHES_DE_UNA_ESTADIA },
    });
    expect(nochesDeLaEstadia("2026-01-01", "2027-01-03")).toEqual({
      ok: false,
      error: "RANGO_DE_NOCHES_INVALIDO",
    });
    for (const [e, s] of [
      ["x", "2026-12-20"],
      ["2026-12-20", 5],
      ["1999-12-31", "2000-01-02"],
      ["2026-02-30", "2026-03-02"],
    ] as const) {
      expect(nochesDeLaEstadia(e, s), `${e} ${String(s)}`).toEqual({
        ok: false,
        error: "FECHA_INVALIDA",
      });
    }
  });
});

describe("estados y transiciones", () => {
  it("solo existen las cuatro transiciones; los tres estados finales no cambian", () => {
    const permitidas = ESTADOS_DE_ESTADIA.flatMap((d) =>
      ESTADOS_DE_ESTADIA.filter((h) => transicionPermitida(d, h)).map((h) => `${d}>${h}`),
    );
    expect(permitidas.sort()).toEqual([
      "CONFIRMADA>CANCELADA",
      "CONFIRMADA>EN_CASA",
      "CONFIRMADA>NO_SHOW",
      "EN_CASA>FINALIZADA",
    ]);
    expect(ESTADOS_DE_ESTADIA.filter(estaAbierta)).toEqual(["CONFIRMADA", "EN_CASA"]);
  });
  it("un estado es uno de los cinco, escrito igual; nada más", () => {
    for (const estado of ESTADOS_DE_ESTADIA) expect(esEstadoDeEstadia(estado), estado).toBe(true);
    for (const malo of ["confirmada", "", "ABIERTA", 1, null, undefined, ["CONFIRMADA"]]) {
      expect(esEstadoDeEstadia(malo), String(malo)).toBe(false);
    }
  });
});

describe("titular anonimizado", () => {
  it("es el mismo texto que exige la base (estadia_anonimizada_ck, 0178)", () => {
    const sql = readFileSync("migraciones/0178_estadia_cliente_y_anonimizacion.sql", "utf8");
    expect(sql).toContain(`titular = '${ESTADIA_ANONIMIZADA_TEXTO}'`);
    expect(ESTADIA_ANONIMIZADA_TEXTO).not.toBe("");
  });
});

describe("personas, documento e importe", () => {
  it("al menos un adulto, enteros y dentro de los límites", () => {
    expect(personasDeLaEstadia(2, 0)).toEqual({ ok: true, valor: { adultos: 2, menores: 0 } });
    expect(personasDeLaEstadia(99, 99)).toEqual({ ok: true, valor: { adultos: 99, menores: 99 } });
    expect(personasDeLaEstadia(1, 100)).toEqual({ ok: false, error: "PERSONAS_INVALIDAS" });
    for (const [a, m] of [
      [0, 0],
      [100, 0],
      [1, -1],
      [1.5, 0],
      ["2", 0],
      [1, undefined],
    ] as const) {
      expect(personasDeLaEstadia(a, m), `${String(a)} ${String(m)}`).toEqual({
        ok: false,
        error: "PERSONAS_INVALIDAS",
      });
    }
  });
  it("el documento va completo o no va, y su número se valida según el tipo", () => {
    expect(documentoDelTitular(undefined, undefined)).toEqual({ ok: true, valor: null });
    expect(documentoDelTitular("DNI", "30.123.456")).toEqual({
      ok: true,
      valor: { tipo: "DNI", numero: "30123456" },
    });
    expect(documentoDelTitular("DNI", "  30123456 ")).toEqual({
      ok: true,
      valor: { tipo: "DNI", numero: "30123456" },
    });
    for (const [t, n] of [
      ["DNI", undefined],
      [undefined, "30123456"],
      ["LC", "123"],
      ["DNI", "012"],
      ["CUIT", "20123456789"],
    ] as const) {
      expect(documentoDelTitular(t, n), `${String(t)} ${String(n)}`).toEqual({
        ok: false,
        error: "DOCUMENTO_INVALIDO",
      });
    }
  });
  it("el importe es texto decimal con punto, sin signo, de hasta dos decimales; opcional", () => {
    expect(importePactadoDeLaEstadia(undefined)).toEqual({ ok: true, valor: null });
    expect(importePactadoDeLaEstadia(null)).toEqual({ ok: true, valor: null });
    expect(importePactadoDeLaEstadia("240000.50")).toEqual({ ok: true, valor: "240000.50" });
    expect(importePactadoDeLaEstadia("240000.5")).toEqual({ ok: true, valor: "240000.50" });
    expect(importePactadoDeLaEstadia("0240000")).toEqual({ ok: true, valor: "240000.00" });
    expect(importePactadoDeLaEstadia("0")).toEqual({ ok: true, valor: "0.00" });
    expect(importePactadoDeLaEstadia("00240000.5")).toEqual({ ok: true, valor: "240000.50" });
    expect(importePactadoDeLaEstadia("000")).toEqual({ ok: true, valor: "0.00" });
    for (const malo of ["-1", "1,5", "1.234", "", " 1", 240000, "1e3", "9999999999"]) {
      expect(importePactadoDeLaEstadia(malo), String(malo)).toEqual({
        ok: false,
        error: "IMPORTE_INVALIDO",
      });
    }
  });
});

describe("check-in, no-show y salida anticipada", () => {
  it("el check-in rige desde el día de la entrada hasta la noche anterior a la salida", () => {
    const e = f("2026-12-20");
    const s = f("2026-12-23");
    expect(puedeRegistrarEntrada(f("2026-12-19"), e, s)).toEqual({
      ok: false,
      error: "ENTRADA_ANTES_DE_FECHA",
    });
    expect(puedeRegistrarEntrada(e, e, s).ok).toBe(true);
    expect(puedeRegistrarEntrada(f("2026-12-22"), e, s).ok).toBe(true);
    expect(puedeRegistrarEntrada(s, e, s)).toEqual({ ok: false, error: "ESTADIA_VENCIDA" });
  });
  it("«no se presentó»: antes de la jornada de la entrada no; en ella es antes de hora; desde la siguiente es de hora (DEC-RES-140)", () => {
    const marcar = (jornada: string) => puedeMarcarNoShow(f(jornada), f("2026-12-20"));
    expect(marcar("2026-12-19")).toEqual({ ok: false, error: "NO_SHOW_ANTICIPADO" });
    expect(marcar("2026-12-20")).toEqual({ ok: true, valor: "ANTES_DE_HORA" });
    expect(marcar("2026-12-21")).toEqual({ ok: true, valor: "DE_HORA" });
  });
  it("salida anticipada: se acorta hasta hoy, con al menos la primera noche; sin acortar, nada", () => {
    const e = f("2026-12-20");
    const s = f("2026-12-25");
    expect(salidaAcortada(f("2026-12-22"), e, s)).toBe("2026-12-22");
    expect(salidaAcortada(f("2026-12-20"), e, s)).toBe("2026-12-21");
    expect(salidaAcortada(f("2026-12-19"), e, s)).toBe("2026-12-21");
    expect(salidaAcortada(f("2026-12-25"), e, s)).toBeNull();
    expect(salidaAcortada(f("2026-12-28"), e, s)).toBeNull();
    // Una estadía de una sola noche que sale el mismo día no se acorta (ya es la primera noche).
    expect(salidaAcortada(f("2026-12-20"), e, f("2026-12-21"))).toBeNull();
  });
});

describe("importe suelto en cero", () => {
  it("es cero solo el cero en su forma canónica; no pactar no es cero", () => {
    expect(importeSueltoEnCero("0.00")).toBe(true);
    expect(importeSueltoEnCero("0.01")).toBe(false);
    expect(importeSueltoEnCero("10.00")).toBe(false);
    expect(importeSueltoEnCero(null)).toBe(false);
  });
});

describe("admitePrecioNuevo", () => {
  it("las abiertas y la finalizada; nunca la cancelada ni la que no se presentó", () => {
    expect(
      (["CONFIRMADA", "EN_CASA", "FINALIZADA", "CANCELADA", "NO_SHOW"] as const).map(
        admitePrecioNuevo,
      ),
    ).toEqual([true, true, true, false, false]);
  });
});
