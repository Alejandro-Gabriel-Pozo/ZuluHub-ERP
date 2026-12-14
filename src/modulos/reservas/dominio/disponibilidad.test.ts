import { describe, expect, it } from "vitest";
import {
  MAXIMO_DE_NOCHES_DE_LA_DISPONIBILIDAD,
  cuposPorTipo,
  ocupacionEnPorcentaje,
  habitacionesPorNoche,
  nochesDeLaDisponibilidad,
  type HabitacionParaLaDisponibilidad,
  type OcupacionParaLaDisponibilidad,
} from "./disponibilidad";

const valor = <T, E>(r: { ok: true; valor: T } | { ok: false; error: E }): T => {
  if (!r.ok) throw new Error(`se esperaba ok y fue ${JSON.stringify(r.error)}`);
  return r.valor;
};

describe("nochesDeLaDisponibilidad", () => {
  it("la noche de entrada cuenta y la de salida no: [desde, hasta)", () => {
    const r = valor(nochesDeLaDisponibilidad("2027-01-30", "2027-02-02"));
    expect(r.noches).toEqual(["2027-01-30", "2027-01-31", "2027-02-01"]);
    expect(r.desde).toBe("2027-01-30");
    expect(r.hasta).toBe("2027-02-02");
  });

  it("una sola noche es válida; cruza el 29 de febrero de un año bisiesto", () => {
    expect(valor(nochesDeLaDisponibilidad("2027-03-01", "2027-03-02")).noches).toEqual([
      "2027-03-01",
    ]);
    expect(valor(nochesDeLaDisponibilidad("2028-02-28", "2028-03-01")).noches).toEqual([
      "2028-02-28",
      "2028-02-29",
    ]);
  });

  it("el tope es de 62 noches: 62 entra y 63 no", () => {
    expect(MAXIMO_DE_NOCHES_DE_LA_DISPONIBILIDAD).toBe(62);
    expect(valor(nochesDeLaDisponibilidad("2027-01-01", "2027-03-04")).noches).toHaveLength(62);
    expect(nochesDeLaDisponibilidad("2027-01-01", "2027-03-05")).toEqual({
      ok: false,
      error: "RANGO_DE_NOCHES_INVALIDO",
    });
  });

  it("rechaza el rango vacío o al revés y lo que no es una fecha del módulo", () => {
    for (const [d, h] of [
      ["2027-01-10", "2027-01-10"],
      ["2027-01-10", "2027-01-09"],
    ] as const) {
      expect(nochesDeLaDisponibilidad(d, h)).toEqual({
        ok: false,
        error: "RANGO_DE_NOCHES_INVALIDO",
      });
    }
    for (const mala of [undefined, null, 20270110, "2027-13-01", "2027-02-30", "1999-12-31", ""]) {
      expect(nochesDeLaDisponibilidad(mala, "2027-01-10")).toEqual({
        ok: false,
        error: "FECHA_INVALIDA",
      });
      expect(nochesDeLaDisponibilidad("2027-01-01", mala)).toEqual({
        ok: false,
        error: "FECHA_INVALIDA",
      });
    }
    expect(nochesDeLaDisponibilidad("2200-12-30", "2201-01-01")).toEqual({
      ok: false,
      error: "FECHA_INVALIDA",
    });
  });
});

const NOCHES = ["2027-01-10", "2027-01-11", "2027-01-12", "2027-01-13"];
const hab = (
  id: string,
  parcial: Partial<HabitacionParaLaDisponibilidad> = {},
): HabitacionParaLaDisponibilidad => ({
  id,
  nombre: id,
  activoDesde: "2020-01-01",
  inactivoDesde: null,
  tipos: [{ tipoId: "T1", vigenteDesde: "2020-01-01" }],
  ...parcial,
});
const ocup = (
  habitacionId: string,
  desde: string,
  hasta: string,
  bloqueoId: string | null = "B",
): OcupacionParaLaDisponibilidad => ({ habitacionId, desde, hasta, bloqueoId });

describe("habitacionesPorNoche", () => {
  it("sin ocupaciones, todo libre", () => {
    const [fila] = habitacionesPorNoche(NOCHES, [hab("h1")], []);
    expect(fila?.porNoche).toEqual(NOCHES.map(() => ({ tipoId: "T1", estado: "LIBRE" })));
  });

  it("una ocupación [desde, hasta) cubre la noche de entrada y no la de salida", () => {
    const [fila] = habitacionesPorNoche(
      NOCHES,
      [hab("h1")],
      [ocup("h1", "2027-01-11", "2027-01-13")],
    );
    expect(fila?.porNoche.map((n) => n?.estado)).toEqual([
      "LIBRE",
      "BLOQUEADA",
      "BLOQUEADA",
      "LIBRE",
    ]);
  });

  it("una ocupación que empieza antes o termina después del rango también pisa sus noches", () => {
    const [fila] = habitacionesPorNoche(
      NOCHES,
      [hab("h1")],
      [ocup("h1", "2027-01-01", "2027-01-11"), ocup("h1", "2027-01-13", "2027-02-01")],
    );
    expect(fila?.porNoche.map((n) => n?.estado)).toEqual([
      "BLOQUEADA",
      "LIBRE",
      "LIBRE",
      "BLOQUEADA",
    ]);
  });

  it("una ocupación de otra habitación no cuenta; sin bloqueo es una estadía (OCUPADA) y gana sobre un bloqueo", () => {
    const filas = habitacionesPorNoche(
      NOCHES,
      [hab("h1"), hab("h2")],
      [ocup("h2", "2027-01-10", "2027-01-12", null), ocup("h2", "2027-01-11", "2027-01-12", "B")],
    );
    expect(filas[0]?.porNoche.every((n) => n?.estado === "LIBRE")).toBe(true);
    expect(filas[1]?.porNoche.map((n) => n?.estado)).toEqual([
      "OCUPADA",
      "OCUPADA",
      "LIBRE",
      "LIBRE",
    ]);
  });

  it("no se ofrece antes de su alta ni desde su baja (el día de baja ya no cuenta)", () => {
    const [fila] = habitacionesPorNoche(
      NOCHES,
      [hab("h1", { activoDesde: "2027-01-11", inactivoDesde: "2027-01-13" })],
      [],
    );
    expect(fila?.porNoche.map((n) => n?.estado ?? null)).toEqual([null, "LIBRE", "LIBRE", null]);
  });

  it("una habitación sin ninguna noche que se ofrezca en el rango no figura", () => {
    expect(habitacionesPorNoche(NOCHES, [hab("h1", { inactivoDesde: "2027-01-10" })], [])).toEqual(
      [],
    );
    expect(habitacionesPorNoche(NOCHES, [hab("h1", { activoDesde: "2027-01-14" })], [])).toEqual(
      [],
    );
  });

  it("el tipo de cada noche es el del último cambio que ya empezó; antes del primero no se ofrece", () => {
    const [fila] = habitacionesPorNoche(
      NOCHES,
      [
        hab("h1", {
          tipos: [
            { tipoId: "T2", vigenteDesde: "2027-01-12" },
            { tipoId: "T1", vigenteDesde: "2027-01-11" },
          ],
        }),
      ],
      [],
    );
    expect(fila?.porNoche.map((n) => n?.tipoId ?? null)).toEqual([null, "T1", "T2", "T2"]);
    expect(fila?.porNoche[0]).toBeNull();
  });

  it("la fecha de entrada de un cambio de tipo es la primera noche del tipo nuevo", () => {
    const [fila] = habitacionesPorNoche(
      NOCHES,
      [
        hab("h1", {
          tipos: [
            { tipoId: "T1", vigenteDesde: "2020-01-01" },
            { tipoId: "T2", vigenteDesde: "2027-01-12" },
          ],
        }),
      ],
      [],
    );
    expect(fila?.porNoche.map((n) => n?.tipoId)).toEqual(["T1", "T1", "T2", "T2"]);
  });
});

describe("cuposPorTipo", () => {
  it("cuenta libres, ocupadas y bloqueadas por tipo y por noche; el total suma las tres", () => {
    const filas = habitacionesPorNoche(
      NOCHES,
      [hab("h1"), hab("h2"), hab("h3", { tipos: [{ tipoId: "T2", vigenteDesde: "2020-01-01" }] })],
      [ocup("h1", "2027-01-11", "2027-01-13"), ocup("h2", "2027-01-12", "2027-01-14", null)],
    );
    const cupos = cuposPorTipo(NOCHES.length, filas);
    expect([...cupos.keys()].sort()).toEqual(["T1", "T2"]);
    expect(cupos.get("T1")).toEqual([
      { total: 2, bloqueadas: 0, habilitadas: 2, ocupadas: 0, libres: 2, ocupacionPorcentaje: 0 },
      { total: 2, bloqueadas: 1, habilitadas: 1, ocupadas: 0, libres: 1, ocupacionPorcentaje: 0 },
      { total: 2, bloqueadas: 1, habilitadas: 1, ocupadas: 1, libres: 0, ocupacionPorcentaje: 100 },
      { total: 2, bloqueadas: 0, habilitadas: 2, ocupadas: 1, libres: 1, ocupacionPorcentaje: 50 },
    ]);
    expect(cupos.get("T2")).toEqual(
      NOCHES.map(() => ({
        total: 1,
        bloqueadas: 0,
        habilitadas: 1,
        ocupadas: 0,
        libres: 1,
        ocupacionPorcentaje: 0,
      })),
    );
  });

  it("una habitación que cambia de tipo cuenta cada noche para el tipo que le rige", () => {
    const filas = habitacionesPorNoche(
      NOCHES,
      [
        hab("h1", {
          tipos: [
            { tipoId: "T1", vigenteDesde: "2020-01-01" },
            { tipoId: "T2", vigenteDesde: "2027-01-12" },
          ],
        }),
      ],
      [],
    );
    const cupos = cuposPorTipo(NOCHES.length, filas);
    expect(cupos.get("T1")?.map((c) => c.total)).toEqual([1, 1, 0, 0]);
    expect(cupos.get("T2")?.map((c) => c.total)).toEqual([0, 0, 1, 1]);
  });

  it("las noches en que una habitación no se ofrece no cuentan para ningún tipo", () => {
    const filas = habitacionesPorNoche(
      NOCHES,
      [hab("h1", { activoDesde: "2027-01-12" }), hab("h2")],
      [],
    );
    expect(
      cuposPorTipo(NOCHES.length, filas)
        .get("T1")
        ?.map((c) => c.total),
    ).toEqual([1, 1, 2, 2]);
  });

  it("solo cuenta las primeras `cantidadDeNoches` noches de cada fila", () => {
    const filas = habitacionesPorNoche(NOCHES, [hab("h1")], []);
    expect(
      cuposPorTipo(2, filas)
        .get("T1")
        ?.map((c) => c.libres),
    ).toEqual([1, 1]);
  });

  it("sin habitaciones no hay tipos", () => {
    expect(cuposPorTipo(4, []).size).toBe(0);
  });
});

describe("ocupacionEnPorcentaje", () => {
  it("es ocupadas ÷ habilitadas redondeado al entero más cercano, la mitad hacia arriba", () => {
    expect(ocupacionEnPorcentaje(0, 4)).toBe(0);
    expect(ocupacionEnPorcentaje(1, 3)).toBe(33);
    expect(ocupacionEnPorcentaje(2, 3)).toBe(67);
    expect(ocupacionEnPorcentaje(1, 8)).toBe(13); // 12,5 → 13
    expect(ocupacionEnPorcentaje(3, 8)).toBe(38); // 37,5 → 38
    expect(ocupacionEnPorcentaje(1, 200)).toBe(1); // 0,5 → 1
    expect(ocupacionEnPorcentaje(199, 200)).toBe(100); // 99,5 → 100
    expect(ocupacionEnPorcentaje(4, 4)).toBe(100);
  });

  it("sin habitaciones habilitadas no divide: 0 %", () => {
    expect(ocupacionEnPorcentaje(0, 0)).toBe(0);
    const filas = habitacionesPorNoche(
      NOCHES,
      [hab("h1")],
      [ocup("h1", "2027-01-10", "2027-01-14")],
    );
    const cupo = cuposPorTipo(NOCHES.length, filas).get("T1")?.[0];
    expect(cupo).toEqual({
      total: 1,
      bloqueadas: 1,
      habilitadas: 0,
      ocupadas: 0,
      libres: 0,
      ocupacionPorcentaje: 0,
    });
  });
});
