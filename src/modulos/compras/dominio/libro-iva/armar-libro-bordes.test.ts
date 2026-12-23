import { describe, expect, it } from "vitest";
import {
  esAlicuotaDelLibro,
  filasDeUnComprobante,
  mesesDelLibro,
  ordenarElLibro,
  totalesDelLibro,
  tributosQueAparecen,
} from "./armar-libro";
import type { ComprobanteParaElLibro, FilaDelLibro } from "./datos";

/** Los bordes del Libro IVA: el período pedido, el orden de las filas, las columnas de tributo y los datos rotos. Lo general, en `armar-libro.test.ts`. */

const base: ComprobanteParaElLibro = {
  id: "00000000-0000-4000-8000-000000000001",
  clase: "FACTURA",
  tipo: "FACTURA_A",
  puntoDeVenta: 4,
  numero: 123,
  fechaDelComprobante: "2026-10-15",
  fechaDeNegocio: "2026-10-16",
  periodo: null,
  naturaleza: "MERCADERIA",
  proveedorCuit: "30711111114",
  proveedorRazonSocial: "Proveedor SA",
  importesPorAlicuota: [],
  netoGravado: "0.00",
  noGravado: "0.00",
  exento: "0.00",
  iva: "0.00",
  tributos: [],
  tributosTotal: "0.00",
  creditoFiscalComputable: "0.00",
  totalCalculado: "0.00",
  estado: "REGISTRADO",
  anuladoEn: null,
  motivoDeAnulacion: null,
};
const filaBase = filasDeUnComprobante(base, "2026-10", "2026-10")[0] as FilaDelLibro;
const fila = (cambios: Partial<FilaDelLibro>): FilaDelLibro => ({ ...filaBase, ...cambios });

describe("el período pedido", () => {
  const invalido = { ok: false, error: "PERIODO_INVALIDO" };
  it("un desde o un hasta que no es una fecha se rechaza, no rompe", () => {
    expect(mesesDelLibro("0000", "2026-10-01")).toEqual(invalido);
    expect(mesesDelLibro("2026-10-01", "zzzz")).toEqual(invalido);
  });
  it("el mismo día como desde y hasta es un mes válido", () => {
    expect(mesesDelLibro("2026-10-05", "2026-10-05")).toEqual({
      ok: true,
      valor: { mesDesde: "2026-10", mesHasta: "2026-10" },
    });
  });
  it("cruzando el año, los meses se cuentan sumando: veintitrés meses se rechazan", () => {
    expect(mesesDelLibro("2026-01-01", "2027-12-01")).toEqual(invalido);
  });
});

describe("datos rotos y rango", () => {
  it("un comprobante posterior al rango no aporta filas", () => {
    expect(filasDeUnComprobante(base, "2026-08", "2026-09")).toEqual([]);
  });
  it("el error de un importe ilegible dice cuál es", () => {
    expect(() =>
      filasDeUnComprobante({ ...base, totalCalculado: "x" }, "2026-10", "2026-10"),
    ).toThrow("no es un decimal de pesos: x");
  });
  it("el error de un anulado sin instante dice qué comprobante es", () => {
    expect(() =>
      filasDeUnComprobante({ ...base, estado: "ANULADO" }, "2026-10", "2026-10"),
    ).toThrow(`El comprobante ${base.id} está anulado y no tiene el instante de la anulación`);
  });
  it("solo las alícuotas del libro son columnas de alícuota", () => {
    expect(esAlicuotaDelLibro("10.5")).toBe(true);
    expect(esAlicuotaDelLibro("22")).toBe(false);
  });
});

describe("el orden del libro", () => {
  // Las claves del orden, de la que más pesa a la que menos, con el valor que va primero y el que va después.
  const claves: readonly (readonly [keyof FilaDelLibro, unknown, unknown])[] = [
    ["mes", "2026-10", "2026-11"],
    ["fechaDelComprobante", "2026-10-01", "2026-10-02"],
    ["codigoDeArca", 1, 6],
    ["puntoDeVenta", 1, 2],
    ["numero", 1, 2],
    ["comprobanteId", "a", "b"],
    ["tipoDeFila", "COMPROBANTE", "ANULACION"],
  ];
  const ordenadas = (a: FilaDelLibro, b: FilaDelLibro) => {
    expect(ordenarElLibro([a, b])).toEqual([a, b]);
    expect(ordenarElLibro([b, a])).toEqual([a, b]);
  };

  it.each(claves.map((c, i) => [c[0], i] as const))(
    "decide %s antes que las claves que le siguen",
    (_clave, i) => {
      const [clave, primero, despues] = claves[i] as (typeof claves)[number];
      // Las claves que siguen apuntan al revés: si decidiera alguna de ellas, el orden saldría invertido.
      const resto = claves.slice(i + 1);
      const a = fila({
        ...Object.fromEntries(resto.map(([k, , d]) => [k, d])),
        [clave]: primero,
      });
      const b = fila({
        ...Object.fromEntries(resto.map(([k, p]) => [k, p])),
        [clave]: despues,
      });
      ordenadas(a, b);
    },
  );

  it.each(["COMPROBANTE", "ANULACION"] as const)(
    "dos filas iguales en todo el orden (%s) quedan como llegaron",
    (tipoDeFila) => {
      const a = fila({ tipoDeFila, naturaleza: "GASTO" });
      const b = fila({ tipoDeFila, naturaleza: "MERCADERIA" });
      expect(ordenarElLibro([a, b])).toEqual([a, b]);
      expect(ordenarElLibro([b, a])).toEqual([b, a]);
    },
  );

  it.each(["puntoDeVenta", "numero", "fechaDelComprobante"] as const)(
    "sin %s la fila va al final",
    (clave) => {
      ordenadas(fila({}), fila({ [clave]: null }));
    },
  );
});

describe("las columnas de tributo", () => {
  const uno = fila({ tributos: [{ tipo: "OTRO_TRIBUTO", importe: "3.00" }] });
  const otro = fila({
    tributos: [
      { tipo: "PERCEPCION_IVA", importe: "1.25" },
      { tipo: "OTRO_TRIBUTO", importe: "0.50" },
    ],
  });

  it("aparecen solo las que tienen importe, en el orden en que se cargan y sin repetirse", () => {
    expect(tributosQueAparecen([uno, otro])).toEqual(["PERCEPCION_IVA", "OTRO_TRIBUTO"]);
    expect(tributosQueAparecen([uno])).toEqual(["OTRO_TRIBUTO"]);
    expect(tributosQueAparecen([fila({})])).toEqual([]);
  });

  it("el total de cada columna suma lo suyo; una fila sin ese tributo suma cero", () => {
    expect(totalesDelLibro([uno, otro], [], ["PERCEPCION_IVA", "OTRO_TRIBUTO"]).porTributo).toEqual(
      [
        { tipo: "PERCEPCION_IVA", importe: "1.25" },
        { tipo: "OTRO_TRIBUTO", importe: "3.50" },
      ],
    );
  });
});
