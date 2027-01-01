import { describe, expect, it } from "vitest";
import type { ClaseDeComprobante, TipoDeComprobante } from "./comprobante-emitido";
import type { FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import {
  decidirAnulacionDelTope,
  decidirCargaDelTope,
  evaluarTopeDeConsumidorFinal,
  faltaIdentificarAlExento,
  LARGO_MAXIMO_DE_LA_NORMA,
  topeVigente,
  type VersionConNorma,
} from "./tope-de-consumidor-final";

const fecha = (texto: string) => texto as FechaCivil;

const version = (
  numero: number,
  vigenteDesde: string,
  extra: Partial<VersionConNorma> = {},
): VersionConNorma => ({
  numero,
  importeEnCentavos: 1_000_000_000n,
  moneda: "ARS",
  vigenteDesde: fecha(vigenteDesde),
  norma: "RG 5700/2025",
  anulaA: null,
  ...extra,
});

const SIN_IDENTIFICAR = { documento: { tipo: "SIN_IDENTIFICAR" } } as const;
const TOPE = { importeEnCentavos: 1_000_000_000n };

describe("evaluarTopeDeConsumidorFinal: bordes del monto", () => {
  it("un centavo por debajo del tope pasa", () => {
    expect(evaluarTopeDeConsumidorFinal(SIN_IDENTIFICAR, "FACTURA", 999_999_999n, TOPE)).toBe(
      "PERMITIDO",
    );
  });

  it("igual al tope BLOQUEA (llega al monto)", () => {
    expect(evaluarTopeDeConsumidorFinal(SIN_IDENTIFICAR, "FACTURA", 1_000_000_000n, TOPE)).toBe(
      "HAY_QUE_IDENTIFICAR",
    );
  });

  it("un centavo por encima bloquea", () => {
    expect(evaluarTopeDeConsumidorFinal(SIN_IDENTIFICAR, "FACTURA", 1_000_000_001n, TOPE)).toBe(
      "HAY_QUE_IDENTIFICAR",
    );
  });

  it("un total de cero o muy chico pasa", () => {
    expect(evaluarTopeDeConsumidorFinal(SIN_IDENTIFICAR, "FACTURA", 0n, TOPE)).toBe("PERMITIDO");
    expect(evaluarTopeDeConsumidorFinal(SIN_IDENTIFICAR, "FACTURA", 1n, TOPE)).toBe("PERMITIDO");
  });

  it("mide el importe de la versión que se le pasa, no uno fijo", () => {
    const otro = { importeEnCentavos: 500n };
    expect(evaluarTopeDeConsumidorFinal(SIN_IDENTIFICAR, "FACTURA", 499n, otro)).toBe("PERMITIDO");
    expect(evaluarTopeDeConsumidorFinal(SIN_IDENTIFICAR, "FACTURA", 500n, otro)).toBe(
      "HAY_QUE_IDENTIFICAR",
    );
  });
});

describe("evaluarTopeDeConsumidorFinal: quién se mide", () => {
  it.each(["CUIT", "CUIL", "CDI", "DNI", "PASAPORTE"] as const)(
    "con %s cargado nunca bloquea, cualquier monto",
    (tipo) => {
      const receptor = { documento: { tipo, numero: "20123456786" } };
      expect(evaluarTopeDeConsumidorFinal(receptor, "FACTURA", 1_000_000_000n, TOPE)).toBe(
        "PERMITIDO",
      );
      expect(evaluarTopeDeConsumidorFinal(receptor, "FACTURA", 99_999_999_999n, TOPE)).toBe(
        "PERMITIDO",
      );
    },
  );

  it.each(["NOTA_CREDITO", "NOTA_DEBITO"] as const satisfies readonly ClaseDeComprobante[])(
    "una %s sin identificar no se bloquea (hereda el receptor de la factura)",
    (clase) => {
      expect(evaluarTopeDeConsumidorFinal(SIN_IDENTIFICAR, clase, 99_999_999_999n, TOPE)).toBe(
        "PERMITIDO",
      );
    },
  );
});

describe("topeVigente", () => {
  it("sin versiones no hay tope (quien llama falla cerrado)", () => {
    expect(topeVigente([], fecha("2026-12-08"))).toBeNull();
  });

  it("una versión que arranca después de la fecha todavía no rige", () => {
    expect(topeVigente([version(1, "2026-12-09")], fecha("2026-12-08"))).toBeNull();
  });

  it("una versión que arranca ese mismo día rige ese día", () => {
    const v = version(1, "2026-12-08");
    expect(topeVigente([v], fecha("2026-12-08"))).toBe(v);
  });

  it("la de mayor número que ya empezó manda, aunque venga primero en la lista", () => {
    const vieja = version(1, "2025-05-29");
    const nueva = version(2, "2026-06-01", { importeEnCentavos: 2_000_000_000n });
    expect(topeVigente([nueva, vieja], fecha("2026-12-08"))).toBe(nueva);
    expect(topeVigente([vieja, nueva], fecha("2026-12-08"))).toBe(nueva);
    // Antes de que arranque la nueva, rige la vieja.
    expect(topeVigente([nueva, vieja], fecha("2026-05-31"))).toBe(vieja);
  });

  it("el número manda sobre la fecha de vigencia: la última cargada que ya empezó gana", () => {
    const a = version(2, "2026-06-01");
    const b = version(3, "2026-03-01");
    expect(topeVigente([a, b], fecha("2026-12-08"))).toBe(b);
  });

  it("la mayor es la de mayor NÚMERO entre las que ya empezaron: v2 desde junio y v3 cargada después con vigencia anterior (marzo)", () => {
    const v1 = version(1, "2025-05-29");
    const v2 = version(2, "2026-06-01");
    const v3 = version(3, "2026-03-01");
    const todas = [v1, v2, v3];
    expect(topeVigente(todas, fecha("2026-02-28"))).toBe(v1);
    expect(topeVigente(todas, fecha("2026-03-01"))).toBe(v3);
    // v2 arranca en junio pero v3 tiene mayor número: sigue rigiendo v3.
    expect(topeVigente(todas, fecha("2026-06-01"))).toBe(v3);
    expect(topeVigente(todas, fecha("2027-01-01"))).toBe(v3);
    // Si se anula v3, vuelve a regir la de mayor número entre las vigentes: v2 desde junio, v1 antes.
    const espejo = version(4, "2026-03-01", { anulaA: 3 });
    expect(topeVigente([...todas, espejo], fecha("2026-04-01"))).toBe(v1);
    expect(topeVigente([...todas, espejo], fecha("2026-06-01"))).toBe(v2);
  });

  it("una versión anulada no rige: la anterior vuelve a regir", () => {
    const vieja = version(1, "2025-05-29");
    const mala = version(2, "2026-06-01", { importeEnCentavos: 5n });
    const espejo = version(3, "2026-06-01", { importeEnCentavos: 5n, anulaA: 2 });
    expect(topeVigente([vieja, mala, espejo], fecha("2026-12-08"))).toBe(vieja);
  });

  it("la fila espejo no es una versión: nunca rige ella misma", () => {
    const mala = version(1, "2025-05-29");
    const espejo = version(2, "2025-05-29", { anulaA: 1 });
    expect(topeVigente([mala, espejo], fecha("2026-12-08"))).toBeNull();
  });
});

describe("decidirCargaDelTope", () => {
  const hoy = fecha("2026-12-08");
  const carga = {
    importe: { moneda: "ARS", monto: "12000000.00" },
    vigenteDesde: "2026-12-08",
    norma: "RG 6000/2026",
  };

  it("acepta una carga que rige desde hoy y toma el número siguiente", () => {
    const hecho = decidirCargaDelTope(carga, [version(1, "2025-05-29")], hoy);
    expect(hecho).toEqual({
      ok: true,
      valor: {
        numero: 2,
        importeEnCentavos: 1_200_000_000n,
        moneda: "ARS",
        vigenteDesde: "2026-12-08",
        norma: "RG 6000/2026",
        anulaA: null,
      },
    });
  });

  it("el número es el siguiente al MAYOR, no a la cantidad", () => {
    const hecho = decidirCargaDelTope(
      carga,
      [version(1, "2025-05-29"), version(7, "2026-01-01")],
      hoy,
    );
    expect(hecho.ok && hecho.valor.numero).toBe(8);
  });

  it("con la lista vacía empieza en 1", () => {
    const hecho = decidirCargaDelTope(carga, [], hoy);
    expect(hecho.ok && hecho.valor.numero).toBe(1);
  });

  it("acepta una vigencia futura", () => {
    const hecho = decidirCargaDelTope({ ...carga, vigenteDesde: "2027-01-01" }, [], hoy);
    expect(hecho.ok && hecho.valor.vigenteDesde).toBe("2027-01-01");
  });

  it("rechaza una vigencia retroactiva (ayer)", () => {
    expect(decidirCargaDelTope({ ...carga, vigenteDesde: "2026-12-07" }, [], hoy)).toEqual({
      ok: false,
      error: "VIGENCIA_RETROACTIVA",
    });
  });

  it.each(["", "2026-13-01", "2026-02-30", "08/12/2026", "2026-12-08T00:00", "mañana"])(
    "rechaza la vigencia «%s» que no es una fecha civil",
    (vigenteDesde) => {
      expect(decidirCargaDelTope({ ...carga, vigenteDesde }, [], hoy)).toEqual({
        ok: false,
        error: "VIGENCIA_INVALIDA",
      });
    },
  );

  it.each(["0.00", "-1.00", "0", "-12000000.00"])(
    "rechaza el importe %s (cero o negativo)",
    (monto) => {
      expect(decidirCargaDelTope({ ...carga, importe: { moneda: "ARS", monto } }, [], hoy)).toEqual(
        {
          ok: false,
          error: "IMPORTE_INVALIDO",
        },
      );
    },
  );

  it.each(["", "abc", "1,5", "1.234", "12 000", "1e7", "99999999999999999999.00"])(
    "rechaza el importe «%s» que no es un decimal de pesos",
    (monto) => {
      expect(decidirCargaDelTope({ ...carga, importe: { moneda: "ARS", monto } }, [], hoy)).toEqual(
        { ok: false, error: "IMPORTE_INVALIDO" },
      );
    },
  );

  it.each(["USD", "ars", "", "EUR"])("rechaza la moneda «%s» (solo ARS)", (moneda) => {
    expect(decidirCargaDelTope({ ...carga, importe: { moneda, monto: "10.00" } }, [], hoy)).toEqual(
      { ok: false, error: "MONEDA_INVALIDA" },
    );
  });

  it("rechaza una norma vacía o de espacios", () => {
    expect(decidirCargaDelTope({ ...carga, norma: "" }, [], hoy)).toEqual({
      ok: false,
      error: "NORMA_OBLIGATORIA",
    });
    expect(decidirCargaDelTope({ ...carga, norma: "   " }, [], hoy)).toEqual({
      ok: false,
      error: "NORMA_OBLIGATORIA",
    });
  });

  it("recorta la norma y rechaza la que pasa del largo máximo (el borde exacto entra)", () => {
    const justa = "N".repeat(LARGO_MAXIMO_DE_LA_NORMA);
    const hecho = decidirCargaDelTope({ ...carga, norma: `  ${justa}  ` }, [], hoy);
    expect(hecho.ok && hecho.valor.norma).toBe(justa);
    expect(decidirCargaDelTope({ ...carga, norma: `${justa}N` }, [], hoy)).toEqual({
      ok: false,
      error: "NORMA_INVALIDA",
    });
  });

  it.each(["RG 5700/2025", "Resolución General 5700/2025", "RG-5700.25", "Disposición Ñandú 3"])(
    "acepta la norma «%s» (letras con tilde y ñ, dígitos, espacio, / . y -)",
    (norma) => {
      const hecho = decidirCargaDelTope({ ...carga, norma }, [], hoy);
      expect(hecho.ok && hecho.valor.norma).toBe(norma);
    },
  );

  it.each([
    "RG <5700>",
    "RG\n5700",
    "RG 5700; DROP",
    "RG 5700 (2025)",
    "RG 5700\u200b",
    "RG 5700 😀",
    "RG\t5700",
  ])("rechaza la norma «%s» con un carácter fuera de la lista de permitidos", (norma) => {
    expect(decidirCargaDelTope({ ...carga, norma }, [], hoy)).toEqual({
      ok: false,
      error: "NORMA_INVALIDA",
    });
  });

  it("compone la norma (NFC) antes de mirar la lista: «é» de dos piezas es la misma letra", () => {
    const hecho = decidirCargaDelTope({ ...carga, norma: "Resolucio\u0301n 1" }, [], hoy);
    expect(hecho.ok && hecho.valor.norma).toBe("Resolución 1");
  });
});

describe("decidirAnulacionDelTope", () => {
  it("repite los datos de la versión anulada y toma el número siguiente", () => {
    const anulada = version(2, "2026-06-01", { importeEnCentavos: 5n, norma: "Norma X" });
    const hecho = decidirAnulacionDelTope(2, [version(1, "2025-05-29"), anulada]);
    expect(hecho).toEqual({
      ok: true,
      valor: {
        numero: 3,
        importeEnCentavos: 5n,
        moneda: "ARS",
        vigenteDesde: "2026-06-01",
        norma: "Norma X",
        anulaA: 2,
      },
    });
  });

  it("no anula una versión que no existe", () => {
    expect(decidirAnulacionDelTope(9, [version(1, "2025-05-29")])).toEqual({
      ok: false,
      error: "VERSION_A_ANULAR_NO_ENCONTRADA",
    });
  });

  it("no anula una versión ya anulada (una sola vez)", () => {
    const hecho = decidirAnulacionDelTope(1, [
      version(1, "2025-05-29"),
      version(2, "2025-05-29", { anulaA: 1 }),
    ]);
    // Anular la ya anulada: el número 1 tiene una anulación; la fila 2 es la anulación.
    expect(hecho).toEqual({ ok: false, error: "VERSION_YA_ANULADA" });
  });

  it("no anula una anulación", () => {
    const hecho = decidirAnulacionDelTope(2, [
      version(1, "2025-05-29"),
      version(2, "2025-05-29", { anulaA: 1 }),
    ]);
    expect(hecho).toEqual({ ok: false, error: "NO_SE_ANULA_UNA_ANULACION" });
  });
});

describe("un exento o no alcanzado sin identificar en letra B", () => {
  const contenido = (tipo: TipoDeComprobante, documento: "SIN_IDENTIFICAR" | "DNI") => ({
    tipo,
    receptor: { documento: { tipo: documento } } as unknown as typeof SIN_IDENTIFICAR,
  });

  it("solo falta identificar cuando se dan las tres cosas", () => {
    expect(faltaIdentificarAlExento(contenido("FACTURA_B", "SIN_IDENTIFICAR"), true)).toBe(true);
    expect(faltaIdentificarAlExento(contenido("FACTURA_B", "SIN_IDENTIFICAR"), false)).toBe(false);
    expect(faltaIdentificarAlExento(contenido("FACTURA_B", "SIN_IDENTIFICAR"), undefined)).toBe(
      false,
    );
    expect(faltaIdentificarAlExento(contenido("FACTURA_B", "DNI"), true)).toBe(false);
    expect(faltaIdentificarAlExento(contenido("FACTURA_A", "SIN_IDENTIFICAR"), true)).toBe(false);
    expect(faltaIdentificarAlExento(contenido("FACTURA_C", "SIN_IDENTIFICAR"), true)).toBe(false);
  });
});

describe("el tope: lo que no es un error de valor no se traga", () => {
  it("una falla inesperada al leer el importe sale como está", () => {
    const importe = {
      moneda: "ARS",
      get monto(): string {
        throw new RangeError("falla inesperada");
      },
    };
    expect(() =>
      decidirCargaDelTope(
        { importe, vigenteDesde: "2027-01-01", norma: "RG 1/2027" },
        [],
        fecha("2027-01-01"),
      ),
    ).toThrow(new RangeError("falla inesperada"));
  });

  it("con dos filas del mismo número rige la primera", () => {
    const primera = version(1, "2026-01-01", { importeEnCentavos: 100n });
    const segunda = version(1, "2026-01-01", { importeEnCentavos: 200n });
    expect(topeVigente([primera, segunda], fecha("2026-06-01"))).toBe(primera);
  });
});
