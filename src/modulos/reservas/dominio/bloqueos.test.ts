import { describe, expect, it } from "vitest";
import type { FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import {
  bloqueaAhora,
  desdeCuandoSeLevanta,
  diasEntre,
  horarioDelBloqueo,
  levantadoDesdeDe,
  MAXIMO_DE_NOCHES_DE_UN_BLOQUEO,
  nochesDelBloqueo,
  nochesEfectivas,
  terminado,
} from "./bloqueos";

const f = (t: string): FechaCivil => t as FechaCivil;
const HOY = f("2026-12-11");

describe("noches de un bloqueo", () => {
  it("cuenta las noches entre «desde» y «hasta»: la del día «hasta» no se bloquea", () => {
    expect(nochesDelBloqueo("2026-12-15", "2026-12-18", HOY)).toEqual({
      ok: true,
      valor: { desde: "2026-12-15", hasta: "2026-12-18", noches: 3 },
    });
    expect(nochesDelBloqueo("2026-12-11", "2026-12-12", HOY)).toMatchObject({ ok: true });
  });

  it("cruza meses, años y bisiestos", () => {
    expect(diasEntre(f("2026-12-30"), f("2027-01-02"))).toBe(3);
    expect(diasEntre(f("2028-02-28"), f("2028-03-01"))).toBe(2);
    expect(diasEntre(f("2027-02-28"), f("2027-03-01"))).toBe(1);
  });

  it("rechaza rangos sin noches, al revés o de más de 366 noches", () => {
    for (const [d, h] of [
      ["2026-12-15", "2026-12-15"],
      ["2026-12-18", "2026-12-15"],
      ["2026-12-15", "2028-01-01"],
    ] as const) {
      expect(nochesDelBloqueo(d, h, HOY), `${d} ${h}`).toEqual({
        ok: false,
        error: "RANGO_DE_NOCHES_INVALIDO",
      });
    }
    expect(nochesDelBloqueo("2026-12-15", "2027-12-16", HOY)).toMatchObject({ ok: true });
    expect(MAXIMO_DE_NOCHES_DE_UN_BLOQUEO).toBe(366);
  });

  it("no bloquea una noche que ya pasó, pero sí la de hoy", () => {
    expect(nochesDelBloqueo("2026-12-10", "2026-12-12", HOY)).toEqual({
      ok: false,
      error: "FECHA_EN_EL_PASADO",
    });
    expect(nochesDelBloqueo("2026-12-11", "2026-12-12", HOY)).toMatchObject({ ok: true });
  });

  it("rechaza lo que no es una fecha del módulo", () => {
    for (const malo of [
      undefined,
      null,
      20261215,
      "15/12/2026",
      "2026-02-30",
      "1999-12-31",
      "2201-01-01",
    ]) {
      expect(nochesDelBloqueo(malo, "2026-12-18", HOY), String(malo)).toEqual({
        ok: false,
        error: "FECHA_INVALIDA",
      });
    }
    expect(nochesDelBloqueo("2026-12-15", "no", HOY)).toEqual({
      ok: false,
      error: "FECHA_INVALIDA",
    });
  });
});

describe("levantar un bloqueo desde hoy", () => {
  it("uno en curso se levanta desde hoy; uno futuro, desde su primera noche; uno terminado no tiene qué levantar", () => {
    expect(levantadoDesdeDe(HOY, f("2026-12-08"), f("2026-12-14"))).toBe("2026-12-11");
    expect(levantadoDesdeDe(HOY, f("2026-12-20"), f("2026-12-23"))).toBe("2026-12-20");
    expect(levantadoDesdeDe(HOY, f("2026-12-11"), f("2026-12-14"))).toBe("2026-12-11");
    expect(levantadoDesdeDe(HOY, f("2026-12-08"), f("2026-12-11"))).toBeNull();
    expect(levantadoDesdeDe(HOY, f("2026-12-01"), f("2026-12-05"))).toBeNull();
  });

  it("las noches efectivas son las anteriores al levantamiento; un bloqueo levantado antes de empezar no ocupa ninguna", () => {
    expect(nochesEfectivas(f("2026-12-08"), f("2026-12-14"), null)).toEqual({
      desde: "2026-12-08",
      hasta: "2026-12-14",
    });
    expect(nochesEfectivas(f("2026-12-08"), f("2026-12-14"), f("2026-12-11"))).toEqual({
      desde: "2026-12-08",
      hasta: "2026-12-11",
    });
    expect(nochesEfectivas(f("2026-12-20"), f("2026-12-23"), f("2026-12-20"))).toBeNull();
  });
});

const alas = (t: string): Date => new Date(`${t}:00-03:00`);
const horario = (
  pedido: Parameters<typeof horarioDelBloqueo>[0],
  ahora = alas("2026-12-11T12:00"),
) => horarioDelBloqueo(pedido, HOY, ahora);
const deHoras = {
  desde: "2026-12-11",
  hasta: "2026-12-11",
  horaDesde: "10:00",
  horaHasta: "16:00",
};

describe("el pedido de un bloqueo: por noches, por horas o sin fin", () => {
  it("por noches no lleva horas y cuenta como siempre (los vacíos de un formulario son «sin hora»)", () => {
    expect(
      horario({ desde: "2026-12-15", hasta: "2026-12-18", horaDesde: "", horaHasta: null }),
    ).toEqual({
      ok: true,
      valor: {
        desde: "2026-12-15",
        hasta: "2026-12-18",
        horaDesde: null,
        horaHasta: null,
        sinFin: false,
        noches: 3,
      },
    });
  });

  it("por horas puede empezar y terminar el mismo día (ninguna noche) o cruzar la medianoche", () => {
    expect(horario(deHoras)).toMatchObject({ ok: true, valor: { noches: 0 } });
    expect(
      horario({ desde: "2026-12-11", hasta: "2026-12-12", horaDesde: "22:00", horaHasta: "04:00" }),
    ).toMatchObject({ ok: true, valor: { noches: 1 } });
    expect(horario({ ...deHoras, desde: "2026-12-12", hasta: "2027-12-13" })).toMatchObject({
      ok: true,
      valor: { noches: 366 },
    });
  });

  it("sin fin guarda el tope del módulo; la hora de inicio es opcional", () => {
    expect(horario({ desde: "2026-12-11", sinFin: true })).toMatchObject({
      ok: true,
      valor: { hasta: "2200-12-31", horaDesde: null, horaHasta: null, sinFin: true },
    });
    expect(horario({ desde: "2026-12-11", horaDesde: "09:00", sinFin: true })).toMatchObject({
      ok: true,
      valor: { horaDesde: "09:00" },
    });
  });

  it("con hora, lo que tiene que ser futuro es el fin: se renueva uno que arrancó hace un rato, también pasada la medianoche", () => {
    expect(
      horario({ ...deHoras, horaDesde: "16:00", horaHasta: "18:00" }, alas("2026-12-11T16:20")),
    ).toMatchObject({ ok: true });
    expect(
      horario({ ...deHoras, desde: "2026-12-10", horaDesde: "23:00" }, alas("2026-12-11T00:20")),
    ).toMatchObject({ ok: true, valor: { noches: 1 } });
    expect(horario(deHoras, alas("2026-12-11T16:00"))).toEqual({
      ok: false,
      error: "FECHA_EN_EL_PASADO",
    });
  });

  it.each<[string, Parameters<typeof horarioDelBloqueo>[0]]>([
    ["HORA_INVALIDA", { ...deHoras, horaHasta: undefined }],
    ["HORA_INVALIDA", { ...deHoras, horaDesde: "" }],
    ["HORA_INVALIDA", { ...deHoras, horaDesde: "24:00" }],
    ["HORA_INVALIDA", { ...deHoras, horaHasta: 16 }],
    ["RANGO_DE_NOCHES_INVALIDO", { ...deHoras, horaHasta: "10:00" }],
    ["RANGO_DE_NOCHES_INVALIDO", { ...deHoras, hasta: "2026-12-10" }],
    ["RANGO_DE_NOCHES_INVALIDO", { ...deHoras, desde: "2026-12-12", hasta: "2027-12-14" }],
    ["RANGO_DE_NOCHES_INVALIDO", { desde: "2026-12-11", sinFin: true, hasta: "2026-12-20" }],
    ["RANGO_DE_NOCHES_INVALIDO", { desde: "2026-12-11", sinFin: true, horaHasta: "10:00" }],
    ["RANGO_DE_NOCHES_INVALIDO", { desde: "2200-12-31", sinFin: true }],
    ["RANGO_DE_NOCHES_INVALIDO", { ...deHoras, sinFin: "si" }],
    ["FECHA_EN_EL_PASADO", { desde: "2026-12-10", sinFin: true }],
    ["FECHA_EN_EL_PASADO", { ...deHoras, desde: "2026-12-09" }],
    ["FECHA_EN_EL_PASADO", { ...deHoras, horaDesde: "08:00", horaHasta: "12:00" }],
    ["FECHA_INVALIDA", { ...deHoras, hasta: undefined }],
    ["FECHA_INVALIDA", { ...deHoras, desde: "x" }],
  ])("rechaza con %s: %o", (esperado, pedido) => {
    expect(horario(pedido)).toEqual({ ok: false, error: esperado });
  });
});

describe("la hora manda: vigente, terminado y desde cuándo se levanta", () => {
  const franja = {
    desde: "2026-12-11",
    hasta: "2026-12-11",
    horaDesde: "10:00",
    horaHasta: "16:00",
    sinFin: false,
  };
  const abierto = {
    ...franja,
    hasta: "2200-12-31",
    horaDesde: null,
    horaHasta: null,
    sinFin: true,
  };

  it("bloquea desde el minuto de inicio y hasta el anterior al de fin", () => {
    expect(bloqueaAhora(franja, alas("2026-12-11T09:59"))).toBe(false);
    expect(bloqueaAhora(franja, alas("2026-12-11T10:00"))).toBe(true);
    expect(bloqueaAhora(franja, alas("2026-12-11T15:59"))).toBe(true);
    expect(bloqueaAhora(franja, alas("2026-12-11T16:00"))).toBe(false);
    expect(bloqueaAhora(abierto, alas("2026-12-10T23:59"))).toBe(false);
    expect(bloqueaAhora(abierto, alas("2030-01-01T00:00"))).toBe(true);
    // Por noches no vale por hora: avisa por sus noches, como siempre.
    expect(
      bloqueaAhora({ ...franja, horaDesde: null, horaHasta: null }, alas("2026-12-11T12:00")),
    ).toBe(false);
  });

  it("termina por hora, por fecha o nunca", () => {
    expect(terminado(franja, HOY, alas("2026-12-11T15:59"))).toBe(false);
    expect(terminado(franja, HOY, alas("2026-12-11T16:00"))).toBe(true);
    const porNoches = { ...franja, horaDesde: null, horaHasta: null };
    expect(terminado(porNoches, HOY, alas("2026-12-11T00:00"))).toBe(true);
    expect(terminado({ ...porNoches, hasta: "2026-12-12" }, HOY, alas("2026-12-11T23:59"))).toBe(
      false,
    );
    expect(terminado(abierto, HOY, alas("2100-01-01T00:00"))).toBe(false);
  });

  it("se levanta desde hoy (o desde su primer día) mientras no haya terminado", () => {
    const ahora = alas("2026-12-11T12:00");
    expect(desdeCuandoSeLevanta(franja, HOY, ahora)).toBe("2026-12-11");
    expect(desdeCuandoSeLevanta(franja, HOY, alas("2026-12-11T16:00"))).toBeNull();
    expect(desdeCuandoSeLevanta({ ...abierto, desde: "2026-12-20" }, HOY, ahora)).toBe(
      "2026-12-20",
    );
    expect(desdeCuandoSeLevanta({ ...abierto, desde: "2026-12-01" }, HOY, ahora)).toBe(HOY);
    expect(
      desdeCuandoSeLevanta(
        { ...franja, desde: "2026-12-08", hasta: "2026-12-11", horaDesde: null, horaHasta: null },
        HOY,
        ahora,
      ),
    ).toBeNull();
  });
});
