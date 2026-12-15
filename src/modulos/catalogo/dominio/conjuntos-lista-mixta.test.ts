/**
 * 0190: un lugar «a elegir» con platos de varias secciones de la carta (dueño, 15/12/2026: «Sí, avanzá con mezclar secciones»). Aparte de `conjuntos.test.ts` para no
 * pasar el tope de líneas.
 */
import { describe, expect, it } from "vitest";
import {
  MAXIMO_DE_PLATOS_POR_LISTA,
  MINIMO_DE_PLATOS_EN_LISTA_MIXTA,
  elegiblesDeLugar,
  validarContenidoDeConjunto,
  validarPlatoDeLista,
  type CandidatoDeLugar,
  type ComponenteDeConjunto,
  type PlatoDeLista,
  type ProductoParaElCombo,
} from "./conjuntos";
import { resolverElecciones, type EleccionPedida } from "./eleccion-de-conjunto";
import { opcionId, productoId, seccionDeCartaId } from "./identificadores";

const BEBIDAS = seccionDeCartaId("seccion-bebidas");
const SIN_ALCOHOL = seccionDeCartaId("seccion-sin-alcohol");
const GASEOSA = productoId("p-gaseosa");
const AGUA = productoId("p-agua");
const SODA = productoId("p-soda");
const CHICA = opcionId("o-chica");
const GRANDE = opcionId("o-grande");

const plato = (id = GASEOSA, cambios: Partial<PlatoDeLista> = {}): PlatoDeLista => ({
  productoId: id,
  varianteOpcionId: null,
  opcionIds: [],
  medidas: [],
  ...cambios,
});
const mixto = (platos: readonly PlatoDeLista[], cantidad = 1): ComponenteDeConjunto => ({
  tipo: "ELECCION_EN_LISTA",
  cantidad,
  platos,
});

describe("validarContenidoDeConjunto: lugar con platos de varias secciones", () => {
  it("de 2 a 50 platos distintos se acepta tal cual (con medidas a elegir también)", () => {
    const dos = [mixto([plato(GASEOSA), plato(AGUA)])];
    expect(validarContenidoDeConjunto(dos)).toEqual({ ok: true, valor: dos });
    const cincuenta = [
      mixto(
        Array.from({ length: MAXIMO_DE_PLATOS_POR_LISTA }, (_, i) => plato(productoId(`p${i}`))),
      ),
    ];
    expect(validarContenidoDeConjunto(cincuenta)).toEqual({ ok: true, valor: cincuenta });
    const conMedidas = [mixto([plato(GASEOSA, { medidas: [CHICA, GRANDE] }), plato(AGUA)])];
    expect(validarContenidoDeConjunto(conMedidas)).toEqual({ ok: true, valor: conMedidas });
    expect(MINIMO_DE_PLATOS_EN_LISTA_MIXTA).toBe(2);
    expect(MAXIMO_DE_PLATOS_POR_LISTA).toBe(50);
  });

  it("sin platos o con uno solo no hay nada que elegir: LISTA_CON_POCOS_PLATOS, y nunca rige «toda la sección»", () => {
    for (const platos of [[], [plato(GASEOSA)]]) {
      expect(validarContenidoDeConjunto([mixto(platos)]), String(platos.length)).toEqual({
        ok: false,
        error: { codigo: "LISTA_CON_POCOS_PLATOS", posicion: 1 },
      });
    }
    // La posición es la del lugar dentro del combo.
    expect(
      validarContenidoDeConjunto([
        { tipo: "FIJO", cantidad: 1, productoId: GASEOSA, varianteOpcionId: null },
        mixto([plato(AGUA)]),
      ]),
    ).toEqual({ ok: false, error: { codigo: "LISTA_CON_POCOS_PLATOS", posicion: 2 } });
  });

  it("más de 50 platos, un plato repetido o medidas mal armadas se rechazan como en un lugar de una sección", () => {
    expect(
      validarContenidoDeConjunto([
        mixto(
          Array.from({ length: MAXIMO_DE_PLATOS_POR_LISTA + 1 }, (_, i) =>
            plato(productoId(`p${i}`)),
          ),
        ),
      ]),
    ).toEqual({ ok: false, error: { codigo: "DEMASIADOS_PLATOS", posicion: 1 } });
    expect(validarContenidoDeConjunto([mixto([plato(GASEOSA), plato(GASEOSA)])])).toEqual({
      ok: false,
      error: { codigo: "PLATO_REPETIDO", posicion: 1, productoId: GASEOSA },
    });
    expect(
      validarContenidoDeConjunto([mixto([plato(GASEOSA, { medidas: [CHICA] }), plato(AGUA)])]),
    ).toEqual({
      ok: false,
      error: { codigo: "MEDIDAS_INVALIDAS", posicion: 1, productoId: GASEOSA },
    });
  });

  it("la cantidad del lugar se valida igual (entera de 1 a 9)", () => {
    for (const cantidad of [0, 10, 1.5]) {
      expect(
        validarContenidoDeConjunto([mixto([plato(GASEOSA), plato(AGUA)], cantidad)]),
        String(cantidad),
      ).toEqual({ ok: false, error: { codigo: "CANTIDAD_INVALIDA", posicion: 1 } });
    }
  });
});

const producto = (
  id: typeof GASEOSA,
  seccion: typeof BEBIDAS | null,
  cambios: Partial<ProductoParaElCombo> = {},
): ProductoParaElCombo => ({
  productoId: id,
  esConjunto: false,
  activo: true,
  seVende: true,
  seccionDeCartaId: seccion,
  grupos: [],
  ...cambios,
});

describe("validarPlatoDeLista: sin sección (lugar con platos de varias secciones)", () => {
  it("cualquier sección, o ninguna, entra; en un lugar de una sección sigue exigiendo la suya", () => {
    expect(validarPlatoDeLista(1, null, plato(AGUA), producto(AGUA, SIN_ALCOHOL))).toEqual({
      ok: true,
      valor: null,
    });
    expect(validarPlatoDeLista(1, null, plato(AGUA), producto(AGUA, null))).toEqual({
      ok: true,
      valor: null,
    });
    expect(validarPlatoDeLista(1, BEBIDAS, plato(AGUA), producto(AGUA, SIN_ALCOHOL))).toEqual({
      ok: false,
      error: {
        codigo: "CANDIDATO_INVALIDO",
        posicion: 1,
        productoId: AGUA,
        causa: "NO_ES_DE_LA_SECCION",
      },
    });
  });

  it("sin sección el plato igual tiene que existir, no ser otro combo y venderse", () => {
    const causa = (c: string) => ({
      ok: false,
      error: { codigo: "CANDIDATO_INVALIDO", posicion: 1, productoId: AGUA, causa: c },
    });
    expect(validarPlatoDeLista(1, null, plato(AGUA), null)).toEqual(causa("NO_EXISTE"));
    expect(
      validarPlatoDeLista(1, null, plato(AGUA), producto(AGUA, BEBIDAS, { esConjunto: true })),
    ).toEqual(causa("ES_CONJUNTO"));
    expect(
      validarPlatoDeLista(1, null, plato(AGUA), producto(AGUA, BEBIDAS, { seVende: false })),
    ).toEqual(causa("NO_SE_VENDE"));
  });
});

const candidato = (
  id: typeof GASEOSA,
  cambios: Partial<CandidatoDeLugar> = {},
): CandidatoDeLugar => ({
  productoId: id,
  esConjunto: false,
  activo: true,
  seVende: true,
  seccionDeCartaId: BEBIDAS,
  medidasConPrecio: [],
  tieneMedidas: false,
  conPrecioVigente: true,
  oculto: false,
  ...cambios,
});

describe("elegiblesDeLugar: sin sección", () => {
  it("son los platos de la lista, de cualquier sección, en el orden de la lista", () => {
    expect(
      elegiblesDeLugar(
        null,
        [plato(AGUA), plato(GASEOSA)],
        [
          candidato(GASEOSA, { seccionDeCartaId: BEBIDAS }),
          candidato(AGUA, { seccionDeCartaId: SIN_ALCOHOL }),
        ],
      ),
    ).toEqual([
      { productoId: AGUA, varianteOpcionId: null },
      { productoId: GASEOSA, varianteOpcionId: null },
    ]);
  });

  it("sin lista no es elegible nadie, aunque haya platos que se venden: nunca rige «toda la sección»", () => {
    expect(elegiblesDeLugar(null, [], [candidato(GASEOSA), candidato(AGUA)])).toEqual([]);
    // En un lugar de una sección, sin lista, sí rige toda la sección.
    expect(elegiblesDeLugar(BEBIDAS, [], [candidato(GASEOSA)])).toEqual([
      { productoId: GASEOSA, varianteOpcionId: null },
    ]);
  });

  it("un plato oculto, pausado, que no se vende, combo, sin precio o que la lista no nombra no entra", () => {
    expect(
      elegiblesDeLugar(
        null,
        [plato(GASEOSA), plato(AGUA), plato(SODA)],
        [
          candidato(GASEOSA, { oculto: true }),
          candidato(AGUA, { activo: false }),
          candidato(SODA, { conPrecioVigente: false }),
          candidato(productoId("p-otro")),
        ],
      ),
    ).toEqual([]);
    expect(
      elegiblesDeLugar(null, [plato(GASEOSA)], [candidato(GASEOSA, { seVende: false })]),
    ).toEqual([]);
    expect(
      elegiblesDeLugar(null, [plato(GASEOSA)], [candidato(GASEOSA, { esConjunto: true })]),
    ).toEqual([]);
  });

  it("un plato de la lista sin sección de carta entra (lo nombra la lista)", () => {
    expect(
      elegiblesDeLugar(
        null,
        [plato(AGUA), plato(GASEOSA)],
        [candidato(AGUA, { seccionDeCartaId: null })],
      ),
    ).toEqual([{ productoId: AGUA, varianteOpcionId: null }]);
  });
});

describe("resolverElecciones: lugar con platos de varias secciones", () => {
  const CONTENIDO = [mixto([plato(GASEOSA), plato(AGUA)], 2)];
  const elegir = (unidad: number, id: string | null): EleccionPedida => ({
    posicion: 1,
    unidad,
    productoId: id,
    opcionIds: [],
    varianteOpcionId: null,
  });

  it("cada unidad elige un plato de la lista, de la sección que sea", () => {
    const r = resolverElecciones(CONTENIDO, [elegir(1, GASEOSA), elegir(2, AGUA)]);
    expect(r.ok && r.valor.map((u) => u.productoId)).toEqual([GASEOSA, AGUA]);
  });

  it("un plato que la lista no nombra es ELECCION_INVALIDA y sin plato ELECCION_INCOMPLETA", () => {
    expect(resolverElecciones(CONTENIDO, [elegir(1, SODA), elegir(2, AGUA)])).toEqual({
      ok: false,
      error: { error: "ELECCION_INVALIDA", posicion: 1, unidad: 1 },
    });
    expect(resolverElecciones(CONTENIDO, [elegir(1, null), elegir(2, AGUA)])).toEqual({
      ok: false,
      error: { error: "ELECCION_INCOMPLETA", posicion: 1, unidad: 1 },
    });
  });

  it("un lugar de lista sin platos (que la base no deja guardar) no admite ninguna elección: cierra, no abre toda la sección", () => {
    expect(resolverElecciones([mixto([])], [elegir(1, GASEOSA)])).toEqual({
      ok: false,
      error: { error: "ELECCION_INVALIDA", posicion: 1, unidad: 1 },
    });
  });

  it("las medidas a elegir de un plato valen igual: sin medida es ELECCION_INCOMPLETA", () => {
    const conMedidas = [mixto([plato(GASEOSA, { medidas: [CHICA, GRANDE] }), plato(AGUA)])];
    expect(resolverElecciones(conMedidas, [elegir(1, GASEOSA)])).toEqual({
      ok: false,
      error: { error: "ELECCION_INCOMPLETA", posicion: 1, unidad: 1 },
    });
    const r = resolverElecciones(conMedidas, [{ ...elegir(1, GASEOSA), varianteOpcionId: GRANDE }]);
    expect(r.ok && r.valor[0]?.varianteOpcionId).toBe(GRANDE);
  });
});
