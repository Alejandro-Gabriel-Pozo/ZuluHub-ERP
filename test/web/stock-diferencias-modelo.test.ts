import { describe, expect, it } from "vitest";
import { texto } from "../../src/capacidades/vocabulario/vocabulario";
import {
  armarLasDiferencias,
  hrefDeDiferencias,
  leerLasDiferencias,
  type DiferenciasDeLaComposicion,
  type PeriodoDeLaComposicion,
} from "../../apps/web/ui/plantillas/stock/diferencias/modelo-de-diferencias";

/** El modelo de vista de «Diferencias observadas» (PR-STK-OBS): faltó o sobró sin signo, «Sin costo» como `null`, períodos del más nuevo al más viejo, marcas y direcciones. Puro. */
const textoDe = (clave: Parameters<typeof texto>[1], valores?: Record<string, string>) =>
  texto({}, clave, valores);
const D1 = "22222222-2222-4222-8222-222222222222";
const D2 = "33333333-3333-4333-8333-333333333333";

const periodo = (cambios: Partial<PeriodoDeLaComposicion> = {}): PeriodoDeLaComposicion => ({
  fechaDesde: "2026-12-01",
  fechaHasta: "2026-12-08",
  duracionDias: 7,
  intervaloDistinto: false,
  faltante: "1.5000",
  faltantePorDia: "0.2",
  porcentaje: "12.5",
  sinConsumoParaComparar: false,
  valor: "1350.00",
  recetaCambio: false,
  afectaVariasRecetas: false,
  unicoConDiferencia: false,
  libroCambioDespuesDelConteo: false,
  ajustesManualesNetos: "0.0000",
  traspasosNetos: "0.0000",
  ...cambios,
});

const dato = (periodos: readonly PeriodoDeLaComposicion[]): DiferenciasDeLaComposicion => ({
  depositos: [
    { id: D1, nombre: "Salón" },
    { id: D2, nombre: "Cámara" },
  ],
  depositoId: null,
  desde: "2026-10-30",
  hasta: "2026-12-10",
  filas: [
    {
      depositoId: D1,
      deposito: "Salón",
      articuloId: "a1",
      nombre: "Queso",
      unidadId: "KILOGRAMO",
      sinDatoSuficiente: false,
      periodos,
      estable: false,
      recetaReal: null,
    },
  ],
});

describe("armarLasDiferencias", () => {
  it("dado un faltante con costo, cuando se arma, entonces dice «Faltó» con la cantidad, el porcentaje, el valor y el por día sin signo", () => {
    const vista = armarLasDiferencias(dato([periodo()]), textoDe);
    expect(vista.filas[0]?.periodos[0]).toMatchObject({
      fechas: "01/12/2026 – 08/12/2026",
      duracion: "7 días",
      intervaloDistinto: false,
      sentido: "Faltó",
      cantidad: "1,5 Kilogramo",
      porcentaje: "12,5",
      valor: "$ 1.350,00",
      porDia: "0,2 Kilogramo por día",
      marcas: [],
    });
  });

  it("dado un sobrante, cuando se arma, entonces dice «Sobró» y nunca muestra el signo", () => {
    const vista = armarLasDiferencias(
      dato([
        periodo({
          faltante: "-2.0000",
          porcentaje: "-10.0",
          valor: "-180.00",
          faltantePorDia: "-0.3",
        }),
      ]),
      textoDe,
    );
    expect(vista.filas[0]?.periodos[0]).toMatchObject({
      sentido: "Sobró",
      cantidad: "2 Kilogramo",
      porcentaje: "10",
      valor: "$ 180,00",
      porDia: "0,3 Kilogramo por día",
    });
  });

  it("dado un ajuste de cierre sin costo y un período sin consumo, cuando se arma, entonces el valor y el porcentaje son null (nunca cero)", () => {
    const vista = armarLasDiferencias(
      dato([periodo({ valor: null, porcentaje: null, sinConsumoParaComparar: true })]),
      textoDe,
    );
    expect(vista.filas[0]?.periodos[0]).toMatchObject({
      valor: null,
      porcentaje: null,
      sinConsumoParaComparar: true,
    });
  });

  it("dado varios períodos, cuando se arma, entonces el más nuevo va primero", () => {
    const vista = armarLasDiferencias(
      dato([
        periodo({ fechaDesde: "2026-11-24", fechaHasta: "2026-12-01" }),
        periodo({ fechaDesde: "2026-12-01", fechaHasta: "2026-12-08" }),
      ]),
      textoDe,
    );
    expect(vista.filas[0]?.periodos.map((p) => p.fechas)).toEqual([
      "01/12/2026 – 08/12/2026",
      "24/11/2026 – 01/12/2026",
    ]);
  });

  it("dado un período con todas sus marcas, cuando se arma, entonces las nombra con sus textos y el intervalo distinto lleva sus días", () => {
    const vista = armarLasDiferencias(
      dato([
        periodo({
          duracionDias: 9,
          intervaloDistinto: true,
          recetaCambio: true,
          afectaVariasRecetas: true,
          unicoConDiferencia: true,
          libroCambioDespuesDelConteo: true,
          ajustesManualesNetos: "-0.5000",
          traspasosNetos: "3.0000",
        }),
      ]),
      textoDe,
    );
    const p = vista.filas[0]?.periodos[0];
    expect(p?.duracion).toBe("Intervalo distinto (9 días)");
    expect(p?.marcas).toEqual([
      texto({}, "stock.observada.receta_cambio"),
      texto({}, "stock.observada.varias_recetas"),
      texto({}, "stock.observada.unico"),
      texto({}, "stock.observada.libro_cambio"),
      "Ajustes manuales del período: -0,5 Kilogramo (declarados por quien los hizo)",
      "Traspasos: 3 Kilogramo",
    ]);
  });

  it("dado una receta real, cuando se arma, entonces la compara con la declarada", () => {
    const base = dato([periodo()]);
    const vista = armarLasDiferencias(
      {
        ...base,
        filas: [
          {
            ...base.filas[0]!,
            estable: true,
            recetaReal: { cantidad: "0.1200", declarada: "0.1000", unidadId: "KILOGRAMO" },
          },
        ],
      },
      textoDe,
    );
    expect(vista.filas[0]).toMatchObject({
      estable: true,
      recetaReal: "Receta real: 0,12 Kilogramo (receta: 0,1 Kilogramo)",
    });
  });

  it("dado el período aplicado, cuando se arma el selector, entonces cada depósito lleva el período y ninguno está marcado si se ven todos", () => {
    const vista = armarLasDiferencias(dato([]), textoDe);
    expect(vista.opciones).toEqual([
      {
        id: D1,
        nombre: "Salón",
        href: `/stock/diferencias?deposito=${D1}&desde=2026-10-30&hasta=2026-12-10`,
        actual: false,
      },
      {
        id: D2,
        nombre: "Cámara",
        href: `/stock/diferencias?deposito=${D2}&desde=2026-10-30&hasta=2026-12-10`,
        actual: false,
      },
    ]);
    expect(armarLasDiferencias({ ...dato([]), depositoId: D2 }, textoDe).opciones[1]?.actual).toBe(
      true,
    );
    expect(vista.accion).toBe("/stock/diferencias");
  });
});

describe("direcciones de «Diferencias observadas»", () => {
  it("dado nada, cuando se arma la dirección, entonces es la pestaña sola", () => {
    expect(hrefDeDiferencias(null)).toBe("/stock/diferencias");
  });

  it("dado una dirección con valores repetidos o de más, cuando se lee, entonces toma solo los textos simples de depósito, desde y hasta", () => {
    expect(
      leerLasDiferencias({ deposito: D1, desde: "2026-12-01", hasta: ["a", "b"], sucursal: "x" }),
    ).toStrictEqual({ depositoId: D1, desde: "2026-12-01" });
    expect(leerLasDiferencias({ hasta: "2026-12-08", deposito: [D1, D2] })).toStrictEqual({
      hasta: "2026-12-08",
    });
    expect(leerLasDiferencias({})).toStrictEqual({});
  });

  it("dado un depósito o un período, cuando se arma la dirección, entonces lleva solo lo que se le dio y las dos fechas juntas", () => {
    expect(hrefDeDiferencias(D1)).toBe(`/stock/diferencias?deposito=${D1}`);
    expect(hrefDeDiferencias(null, { desde: "2026-12-01", hasta: "2026-12-08" })).toBe(
      "/stock/diferencias?desde=2026-12-01&hasta=2026-12-08",
    );
  });
});

describe("armarLasDiferencias: claves y bordes", () => {
  it("dado dos filas y dos períodos, cuando se arma, entonces cada uno lleva su clave (depósito y artículo; fechas)", () => {
    const base = dato([periodo(), periodo({ fechaDesde: "2026-12-08", fechaHasta: "2026-12-15" })]);
    const vista = armarLasDiferencias(
      { ...base, filas: [...base.filas, { ...base.filas[0]!, depositoId: D2 }] },
      textoDe,
    );
    expect(vista.filas.map((f) => f.id)).toEqual([`${D1}-a1`, `${D2}-a1`]);
    expect(vista.filas[0]?.periodos.map((p) => p.id)).toEqual([
      "2026-12-08-2026-12-15",
      "2026-12-01-2026-12-08",
    ]);
  });

  it("dado dos conteos en la misma fecha (sin faltante por día) y un ajuste cero con signo, cuando se arma, entonces no hay por día ni marca de ajuste", () => {
    const vista = armarLasDiferencias(
      dato([periodo({ faltantePorDia: null, ajustesManualesNetos: "-0.0000" })]),
      textoDe,
    );
    expect(vista.filas[0]?.periodos[0]?.porDia).toBeNull();
    expect(vista.filas[0]?.periodos[0]?.marcas).toEqual([]);
  });

  it("dado una fecha que no es una fecha civil, cuando se arma, entonces no se muestra (no se inventa una)", () => {
    const vista = armarLasDiferencias(dato([periodo({ fechaDesde: "ayer" })]), textoDe);
    expect(vista.filas[0]?.periodos[0]?.fechas).toBe(" – 08/12/2026");
  });
});
