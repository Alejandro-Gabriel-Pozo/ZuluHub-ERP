import { describe, expect, it } from "vitest";
import type { FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import {
  alCopiarSigueSiendoDeTarifa,
  esCero,
  hayNocheGratisSinMotivo,
  importeDeRenglon,
  importeInverso,
  laNocheSePuedePasar,
  nochesSinPrecio,
  renglonesFueraDeLasNoches,
  repartirElTotal,
  seCopiaElPrecioDeLaNoche,
  sinNochesEnCero,
  leerLoVisto,
  mismasNoches,
  sumaDeImportes,
  saldoDeLaEstadia,
  totalesPorNoche,
  sumaMenorQue,
  superaElSaldo,
} from "./precio-pactado";

const f = (t: string) => t as FechaCivil;
const TRES = [f("2027-01-10"), f("2027-01-11"), f("2027-01-12")];

describe("precio pactado: dominio", () => {
  it("las noches sin precio son las de [entrada, salida) que no tienen renglón, en orden", () => {
    expect(nochesSinPrecio(f("2027-01-10"), f("2027-01-13"), [])).toEqual(TRES);
    expect(nochesSinPrecio(f("2027-01-10"), f("2027-01-13"), ["2027-01-11", "2027-01-11"])).toEqual(
      [f("2027-01-10"), f("2027-01-12")],
    );
    expect(nochesSinPrecio(f("2027-01-10"), f("2027-01-11"), ["2027-01-10"])).toEqual([]);
    expect(nochesSinPrecio(f("2027-01-10"), f("2027-01-10"), [])).toEqual([]);
  });

  it("queda fuera lo anterior a la entrada y desde el día de salida", () => {
    const renglones = ["2027-01-09", "2027-01-10", "2027-01-12", "2027-01-13"].map((noche) => ({
      noche,
    }));
    expect(renglonesFueraDeLasNoches(renglones, "2027-01-10", "2027-01-13")).toEqual([
      { noche: "2027-01-09" },
      { noche: "2027-01-13" },
    ]);
  });

  it("100,00 en 3 noches es 33,33 + 33,33 + 33,34: el resto va a la última", () => {
    expect(repartirElTotal("100", TRES, null)).toEqual({
      ok: true,
      valor: [
        { noche: TRES[0], importe: "33.33", motivoDeCortesia: null },
        { noche: TRES[1], importe: "33.33", motivoDeCortesia: null },
        { noche: TRES[2], importe: "33.34", motivoDeCortesia: null },
      ],
    });
  });

  it("un total que deja una noche en cero exige motivo, y el motivo queda solo en esas noches", () => {
    expect(repartirElTotal("0.02", TRES, null)).toEqual({
      ok: false,
      error: "CORTESIA_SIN_MOTIVO",
    });
    expect(repartirElTotal("0.02", TRES, "Atención")).toEqual({
      ok: true,
      valor: [
        { noche: TRES[0], importe: "0.00", motivoDeCortesia: "Atención" },
        { noche: TRES[1], importe: "0.00", motivoDeCortesia: "Atención" },
        { noche: TRES[2], importe: "0.02", motivoDeCortesia: null },
      ],
    });
    expect(repartirElTotal("0", TRES, null)).toEqual({ ok: false, error: "CORTESIA_SIN_MOTIVO" });
    expect(repartirElTotal("0.03", TRES, null).ok).toBe(true);
  });

  it("un motivo de cortesía sin ninguna noche en cero se rechaza", () => {
    expect(repartirElTotal("100", TRES, "Atención")).toEqual({
      ok: false,
      error: "MOTIVO_INVALIDO",
    });
    expect(importeDeRenglon("1", "Atención")).toEqual({ ok: false, error: "MOTIVO_INVALIDO" });
  });

  it("un total ausente, mal escrito, negativo o numérico se rechaza, y sin noches no se reparte", () => {
    for (const total of [null, undefined, "", "-1", "1,5", "1.234", 100]) {
      expect(repartirElTotal(total, TRES, "x")).toEqual({ ok: false, error: "IMPORTE_INVALIDO" });
    }
    expect(repartirElTotal("10", [], "x")).toEqual({ ok: false, error: "IMPORTE_INVALIDO" });
  });

  it("el importe de un renglón sale canónico; en cero exige motivo", () => {
    expect(importeDeRenglon("0100.5", null)).toEqual({ ok: true, valor: "100.50" });
    expect(importeDeRenglon("0", null)).toEqual({ ok: false, error: "CORTESIA_SIN_MOTIVO" });
    expect(importeDeRenglon("0", "x")).toEqual({ ok: true, valor: "0.00" });
    expect(importeDeRenglon(null, "x")).toEqual({ ok: false, error: "IMPORTE_INVALIDO" });
    expect(importeDeRenglon("x", "x")).toEqual({ ok: false, error: "IMPORTE_INVALIDO" });
    expect(esCero("0.00")).toBe(true);
    expect(esCero("0.01")).toBe(false);
  });

  it("se pasan las noches ya empezadas antes de hoy y la de la entrada: lo que una salida anticipada ya no saca", () => {
    const dormida = { noDormida: false, finalizada: false };
    expect(laNocheSePuedePasar("2027-01-10", "2027-01-10", "2027-01-10", dormida)).toBe(true);
    expect(laNocheSePuedePasar("2027-01-11", "2027-01-11", "2027-01-10", dormida)).toBe(false);
    expect(laNocheSePuedePasar("2027-01-11", "2027-01-12", "2027-01-10", dormida)).toBe(true);
    expect(laNocheSePuedePasar("2027-01-12", "2027-01-11", "2027-01-10", dormida)).toBe(false);
  });

  it("la noche no dormida se pasa solo con la estadía finalizada, sea cual sea el día", () => {
    const enCasa = { noDormida: true, finalizada: false };
    const finalizada = { noDormida: true, finalizada: true };
    expect(laNocheSePuedePasar("2027-01-10", "2027-01-20", "2027-01-10", enCasa)).toBe(false);
    expect(laNocheSePuedePasar("2027-01-20", "2027-01-11", "2027-01-10", finalizada)).toBe(true);
  });

  it("el inverso de un cargo es el mismo importe con el signo cambiado", () => {
    expect(importeInverso("33.34")).toBe("-33.34");
    expect(importeInverso("-33.34")).toBe("33.34");
    expect(importeInverso("0.00")).toBe("0.00");
  });

  it("la suma de una noche es menor que la de referencia solo si de verdad es menor", () => {
    expect(sumaMenorQue(["99.99"], ["100.00"])).toBe(true);
    expect(sumaMenorQue(["100.00"], ["100.00"])).toBe(false);
    expect(sumaMenorQue(["100.01"], ["100.00"])).toBe(false);
    expect(sumaMenorQue(["60.00", "40.00"], ["50.00", "50.00"])).toBe(false);
    expect(sumaMenorQue(["60.00", "39.99"], ["100.00"])).toBe(true);
  });

  const fila = (
    importe: string,
    clave: string | null,
    origen: "TARIFA" | "MANUAL" | "PACTADO" = "MANUAL",
    motivoDeCortesia: string | null = null,
  ) => ({ importe, clave, origen, motivoDeCortesia });

  it("el precio de una noche se copia si cobra algo y lo que está en cero es un incluido o un cero de la tarifa", () => {
    const base = fila("70000.00", "ARMADO", "TARIFA");
    expect(seCopiaElPrecioDeLaNoche([base])).toBe(true);
    expect(seCopiaElPrecioDeLaNoche([fila("100.00", null)])).toBe(true);
    expect(seCopiaElPrecioDeLaNoche([base, fila("0.00", "INCLUIDO", "PACTADO")])).toBe(true);
    expect(seCopiaElPrecioDeLaNoche([base, fila("0.00", "MENOR_INCLUIDO", "TARIFA")])).toBe(true);
    expect(seCopiaElPrecioDeLaNoche([base, fila("0.00", "ADULTO", "TARIFA")])).toBe(true);
    expect(seCopiaElPrecioDeLaNoche([base, fila("0.00", "MENOR", "MANUAL")])).toBe(false);
    expect(seCopiaElPrecioDeLaNoche([base, fila("0.00", null, "PACTADO")])).toBe(false);
    expect(seCopiaElPrecioDeLaNoche([base, fila("0.00", "ADULTO", "TARIFA", "Regalo")])).toBe(
      false,
    );
    expect(seCopiaElPrecioDeLaNoche([fila("0.00", "ARMADO", "TARIFA")])).toBe(false);
    expect(seCopiaElPrecioDeLaNoche([fila("0.00", "INCLUIDO", "PACTADO")])).toBe(false);
    expect(seCopiaElPrecioDeLaNoche([])).toBe(false);
  });

  it("al copiar, solo el cero de la tarifa (no incluido, sin motivo) conserva su origen", () => {
    expect(alCopiarSigueSiendoDeTarifa(fila("0.00", "ADULTO", "TARIFA"))).toBe(true);
    expect(alCopiarSigueSiendoDeTarifa(fila("0.01", "ADULTO", "TARIFA"))).toBe(false);
    expect(alCopiarSigueSiendoDeTarifa(fila("0.00", "ADULTO", "MANUAL"))).toBe(false);
    expect(alCopiarSigueSiendoDeTarifa(fila("0.00", "ADULTO", "TARIFA", "Regalo"))).toBe(false);
    expect(alCopiarSigueSiendoDeTarifa(fila("0.00", "INCLUIDO", "TARIFA"))).toBe(false);
    expect(alCopiarSigueSiendoDeTarifa(fila("0.00", "MENOR_INCLUIDO", "TARIFA"))).toBe(false);
  });

  it("la tarifa no pacta una noche que da cero; un incluido en cero no saca una noche que cobra", () => {
    const r = (noche: string, importe: string) => ({ noche, importe });
    const cobrada = [r("2026-12-10", "70000.00"), r("2026-12-10", "0.00")];
    const gratis = [r("2026-12-11", "0.00"), r("2026-12-11", "0.00")];
    expect(sinNochesEnCero([...gratis, ...cobrada, r("2026-12-12", "0.01")])).toEqual([
      ...cobrada,
      r("2026-12-12", "0.01"),
    ]);
    expect(sinNochesEnCero(gratis)).toEqual([]);
    expect(sinNochesEnCero([])).toEqual([]);
  });
});

describe("sumaDeImportes", () => {
  it("suma exacta en texto con dos decimales; sin ninguno, cero", () => {
    expect(sumaDeImportes(["0.10", "0.20", "70000"])).toBe("70000.30");
    expect(sumaDeImportes([])).toBe("0.00");
  });
});

describe("totalesPorNoche y mismasNoches", () => {
  const visto = [
    { noche: "2026-12-12", total: "70.00" },
    { noche: "2026-12-13", total: "30.00" },
  ];
  it("suma cada noche y las ordena por fecha", () => {
    expect(
      totalesPorNoche([
        { noche: "2026-12-13", importe: "30" },
        { noche: "2026-12-12", importe: "50" },
        { noche: "2026-12-12", importe: "20" },
      ]),
    ).toEqual(visto);
    expect(totalesPorNoche([])).toEqual([]);
  });
  it("iguales sin importar el orden; distintos si cambia una noche, un importe, falta o se repite", () => {
    expect(mismasNoches([...visto].reverse(), visto)).toBe(true);
    const [a, b] = visto as [(typeof visto)[number], (typeof visto)[number]];
    // Plata que pasa de una noche a otra sin cambiar el total.
    expect(
      mismasNoches(
        [
          { ...a, total: "60.00" },
          { ...b, total: "40.00" },
        ],
        visto,
      ),
    ).toBe(false);
    expect(mismasNoches([a, { ...b, noche: "2026-12-14" }], visto)).toBe(false);
    expect(mismasNoches([a], visto)).toBe(false);
    expect(mismasNoches(visto, [a])).toBe(false);
    expect(mismasNoches([a, a], visto)).toBe(false);
    expect(mismasNoches([a, a], [a, a])).toBe(false);
  });
});

describe("leerLoVisto", () => {
  it("deja cada importe en la forma canónica", () => {
    expect(leerLoVisto([{ noche: "2026-12-12", total: "70" }])).toEqual({
      ok: true,
      valor: [{ noche: "2026-12-12", total: "70.00" }],
    });
    expect(leerLoVisto([])).toEqual({ ok: true, valor: [] });
  });
  it("rechaza lo que no es una lista, una fecha que no existe y un importe ausente, mal escrito o numérico", () => {
    expect(leerLoVisto("70")).toEqual({ ok: false, error: "IMPORTE_INVALIDO" });
    // Un objeto que «se lee» como fecha tampoco es un texto.
    for (const noche of ["2026-02-30", 5, { toString: () => "2026-12-12" }]) {
      expect(leerLoVisto([{ noche, total: "1" }])).toEqual({ ok: false, error: "FECHA_INVALIDA" });
    }
    for (const total of [null, undefined, "-1", "1,5", 70]) {
      expect(leerLoVisto([{ noche: "2026-12-12", total }])).toEqual({
        ok: false,
        error: "IMPORTE_INVALIDO",
      });
    }
  });
});

describe("hayNocheGratisSinMotivo", () => {
  const r = (noche: string, importe: string, motivoDeCortesia: string | null = null) => ({
    noche,
    importe,
    motivoDeCortesia,
  });
  it("solo un incluido en cero deja la noche gratis sin motivo", () => {
    expect(hayNocheGratisSinMotivo([r("1", "0.00")])).toBe(true);
    expect(hayNocheGratisSinMotivo([r("1", "100.00"), r("2", "0.00"), r("2", "0")])).toBe(true);
  });
  it("no la deja si la noche cobra algo, tiene la cortesía o no tiene renglones", () => {
    expect(hayNocheGratisSinMotivo([])).toBe(false);
    expect(hayNocheGratisSinMotivo([r("1", "0.00"), r("1", "0.01")])).toBe(false);
    expect(hayNocheGratisSinMotivo([r("1", "0.00", "Aniversario"), r("1", "0.00")])).toBe(false);
  });
});

describe("saldo de la estadía", () => {
  const sinPasar = (...importes: string[]) => importes.map((importe) => ({ importe }));

  it("es la cuenta más las noches sin pasar, exacto a dos decimales", () => {
    expect(saldoDeLaEstadia("0.10", sinPasar("0.20"))).toBe("0.30");
    expect(saldoDeLaEstadia("100.00", sinPasar("100.00", "150.50"))).toBe("350.50");
    expect(saldoDeLaEstadia("9999999999999.99", sinPasar("0.01"))).toBe("10000000000000.00");
  });

  it("sin cuenta es lo pendiente; sin noches pendientes es la cuenta, aun negativa por un contraasiento", () => {
    expect(saldoDeLaEstadia("0.00", sinPasar("400.00"))).toBe("400.00");
    expect(saldoDeLaEstadia("-30.00", [])).toBe("-30.00");
    expect(saldoDeLaEstadia("0.00", [])).toBe("0.00");
  });

  it("pasar una noche (deja de estar pendiente y entra a la cuenta) no cambia el saldo", () => {
    expect(saldoDeLaEstadia("100.00", sinPasar("100.00"))).toBe(
      saldoDeLaEstadia("0.00", sinPasar("100.00", "100.00")),
    );
  });
});

describe("el saldo con cobros", () => {
  it("resta lo cobrado, con centavos exactos, y puede quedar a favor", () => {
    expect(saldoDeLaEstadia("100.10", [{ importe: "0.20" }], ["0.30"])).toBe("100.00");
    expect(saldoDeLaEstadia("0.00", [{ importe: "200.00" }], ["80.00", "120.00"])).toBe("0.00");
    expect(saldoDeLaEstadia("0.00", [{ importe: "50.00" }], ["80.00"])).toBe("-30.00");
  });

  it("cobrar justo el saldo se puede; un centavo más, o con saldo cero o a favor, no", () => {
    expect(superaElSaldo("100.00", "100.00")).toBe(false);
    expect(superaElSaldo("100.00", "99.99")).toBe(false);
    expect(superaElSaldo("100.00", "100.01")).toBe(true);
    expect(superaElSaldo("0.00", "0.01")).toBe(true);
    expect(superaElSaldo("-30.00", "0.01")).toBe(true);
  });
});
