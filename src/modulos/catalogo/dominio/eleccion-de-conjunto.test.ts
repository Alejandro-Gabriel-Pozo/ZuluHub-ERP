import { describe, expect, it } from "vitest";
import type { ComponenteDeConjunto } from "./conjuntos";
import {
  alicuotaDeLaLinea,
  eleccionesDeUnaLineaSellada,
  resolverElecciones,
  type EleccionPedida,
} from "./eleccion-de-conjunto";
import { opcionId, productoId, seccionDeCartaId } from "./identificadores";

const FUNGHI = productoId("p-funghi");
const COLA = productoId("p-cola");
const PECHUGA = productoId("p-pechuga");
const BIFE = productoId("p-bife");
const MEDIANA = opcionId("o-mediana");
const FRITAS = opcionId("o-fritas");
const SIN_SAL = "o-sin-sal";
const BEBIDAS = seccionDeCartaId("s-bebidas");
const PRINCIPALES = seccionDeCartaId("s-principales");

/** Fijo ×2 (con medida), bebida a elegir en la sección (sin lista) y plato a elegir de una lista con opción predefinida. */
const CONTENIDO: readonly ComponenteDeConjunto[] = [
  { tipo: "FIJO", cantidad: 2, productoId: FUNGHI, varianteOpcionId: MEDIANA },
  { tipo: "ELECCION_EN_SECCION", cantidad: 1, seccionDeCartaId: BEBIDAS, platos: [] },
  {
    tipo: "ELECCION_EN_SECCION",
    cantidad: 1,
    seccionDeCartaId: PRINCIPALES,
    platos: [{ productoId: PECHUGA, varianteOpcionId: null, opcionIds: [FRITAS] }],
  },
];

const fijo = (unidad: number, opcionIds: readonly string[] = []): EleccionPedida => ({
  posicion: 1,
  unidad,
  productoId: null,
  opcionIds,
});
const bebida: EleccionPedida = { posicion: 2, unidad: 1, productoId: COLA, opcionIds: [] };
const plato: EleccionPedida = { posicion: 3, unidad: 1, productoId: PECHUGA, opcionIds: [SIN_SAL] };

describe("resolverElecciones", () => {
  it("resuelve cada (posición, unidad) en orden, con el producto, la medida fija y las predefinidas de la promoción, sin importar el orden pedido", () => {
    const r = resolverElecciones(CONTENIDO, [plato, fijo(2), bebida, fijo(1, [SIN_SAL])]);
    expect(r).toEqual({
      ok: true,
      valor: [
        {
          posicion: 1,
          unidad: 1,
          lugar: CONTENIDO[0],
          productoId: FUNGHI,
          varianteOpcionId: MEDIANA,
          predefinidas: [],
          opcionIds: [SIN_SAL],
        },
        {
          posicion: 1,
          unidad: 2,
          lugar: CONTENIDO[0],
          productoId: FUNGHI,
          varianteOpcionId: MEDIANA,
          predefinidas: [],
          opcionIds: [],
        },
        {
          posicion: 2,
          unidad: 1,
          lugar: CONTENIDO[1],
          productoId: COLA,
          varianteOpcionId: null,
          predefinidas: [],
          opcionIds: [],
        },
        {
          posicion: 3,
          unidad: 1,
          lugar: CONTENIDO[2],
          productoId: PECHUGA,
          varianteOpcionId: null,
          predefinidas: [FRITAS],
          opcionIds: [SIN_SAL],
        },
      ],
    });
  });

  it("un combo sin contenido no se vende", () => {
    expect(resolverElecciones([], [])).toEqual({
      ok: false,
      error: { error: "CONJUNTO_SIN_CONTENIDO" },
    });
  });

  it("falta la elección de una unidad: ELECCION_INCOMPLETA con la primera que falta", () => {
    expect(resolverElecciones(CONTENIDO, [fijo(1), bebida, plato])).toEqual({
      ok: false,
      error: { error: "ELECCION_INCOMPLETA", posicion: 1, unidad: 2 },
    });
    expect(resolverElecciones(CONTENIDO, [fijo(1), fijo(2), bebida])).toEqual({
      ok: false,
      error: { error: "ELECCION_INCOMPLETA", posicion: 3, unidad: 1 },
    });
  });

  it("un lugar a elegir sin producto: ELECCION_INCOMPLETA", () => {
    expect(
      resolverElecciones(CONTENIDO, [fijo(1), fijo(2), { ...bebida, productoId: null }, plato]),
    ).toEqual({ ok: false, error: { error: "ELECCION_INCOMPLETA", posicion: 2, unidad: 1 } });
  });

  it.each([
    ["una posición que no existe", { posicion: 4, unidad: 1 }],
    ["la posición cero", { posicion: 0, unidad: 1 }],
    ["una posición fraccionaria", { posicion: 1.5, unidad: 1 }],
    ["la unidad cero", { posicion: 2, unidad: 0 }],
    ["una unidad más allá de la cantidad", { posicion: 1, unidad: 3 }],
    ["una unidad fraccionaria", { posicion: 1, unidad: 1.5 }],
  ])("%s: ELECCION_INVALIDA", (_, donde) => {
    const r = resolverElecciones(CONTENIDO, [
      fijo(1),
      fijo(2),
      bebida,
      plato,
      { ...donde, productoId: null, opcionIds: [] },
    ]);
    expect(r).toEqual({ ok: false, error: { error: "ELECCION_INVALIDA", ...donde } });
  });

  it("la última unidad de un lugar con cantidad es válida (el borde)", () => {
    expect(resolverElecciones(CONTENIDO, [fijo(2), fijo(1), bebida, plato]).ok).toBe(true);
  });

  it("dos elecciones para la misma unidad: ELECCION_INVALIDA", () => {
    expect(resolverElecciones(CONTENIDO, [fijo(1), fijo(2), bebida, bebida, plato])).toEqual({
      ok: false,
      error: { error: "ELECCION_INVALIDA", posicion: 2, unidad: 1 },
    });
  });

  it("un producto en un lugar fijo (no se elige): ELECCION_INVALIDA", () => {
    expect(
      resolverElecciones(CONTENIDO, [fijo(1), { ...fijo(2), productoId: FUNGHI }, bebida, plato]),
    ).toEqual({ ok: false, error: { error: "ELECCION_INVALIDA", posicion: 1, unidad: 2 } });
  });

  it("un plato que la lista de la promoción no incluye: ELECCION_INVALIDA", () => {
    expect(
      resolverElecciones(CONTENIDO, [fijo(1), fijo(2), bebida, { ...plato, productoId: BIFE }]),
    ).toEqual({ ok: false, error: { error: "ELECCION_INVALIDA", posicion: 3, unidad: 1 } });
  });
});

describe("alicuotaDeLaLinea", () => {
  it("la alícuota de todas las unidades es la de la línea", () => {
    expect(
      alicuotaDeLaLinea("14000", [
        { alicuota: "21", precioDeLista: "12500" },
        { alicuota: "21", precioDeLista: "0" },
      ]),
    ).toEqual({ ok: true, valor: "21" });
  });

  it.each([[["21", "10.5"]], [["10.5", "21"]], [["21", "21", "10.5"]]])(
    "dos alícuotas distintas (%j): CONJUNTO_CON_ALICUOTAS_DISTINTAS (restricción B)",
    (alicuotas) => {
      expect(
        alicuotaDeLaLinea(
          "100",
          alicuotas.map((alicuota) => ({ alicuota, precioDeLista: "1" })),
        ),
      ).toEqual({ ok: false, error: "CONJUNTO_CON_ALICUOTAS_DISTINTAS" });
    },
  );

  it("con precio del combo y ninguna unidad con precio de lista no hay con qué repartir", () => {
    expect(
      alicuotaDeLaLinea("0.01", [
        { alicuota: "21", precioDeLista: "0" },
        { alicuota: "21", precioDeLista: "0.000000" },
      ]),
    ).toEqual({ ok: false, error: "CONJUNTO_SIN_PRECIOS_DE_REFERENCIA" });
  });

  it("un combo a $0 se reparte en ceros aunque ninguna unidad tenga precio", () => {
    expect(alicuotaDeLaLinea("0", [{ alicuota: "10.5", precioDeLista: "0" }])).toEqual({
      ok: true,
      valor: "10.5",
    });
  });

  it("sin unidades no hay línea", () => {
    expect(alicuotaDeLaLinea("0", [])).toEqual({
      ok: false,
      error: "CONJUNTO_SIN_PRECIOS_DE_REFERENCIA",
    });
  });
});

describe("eleccionesDeUnaLineaSellada", () => {
  it("reconstruye lo que pidió el cliente: sin producto en el fijo y sin las opciones que predefine la promoción", () => {
    expect(
      eleccionesDeUnaLineaSellada(CONTENIDO, [
        { posicion: 1, unidad: 1, productoId: FUNGHI, opcionIds: [SIN_SAL] },
        { posicion: 1, unidad: 2, productoId: FUNGHI, opcionIds: [] },
        { posicion: 2, unidad: 1, productoId: COLA, opcionIds: [SIN_SAL] },
        { posicion: 3, unidad: 1, productoId: PECHUGA, opcionIds: [FRITAS, SIN_SAL] },
      ]),
    ).toEqual([fijo(1, [SIN_SAL]), fijo(2), { ...bebida, opcionIds: [SIN_SAL] }, plato]);
  });

  it("un plato que la lista no nombra conserva todas sus opciones (nada que restar)", () => {
    expect(
      eleccionesDeUnaLineaSellada(CONTENIDO, [
        { posicion: 3, unidad: 1, productoId: BIFE, opcionIds: [FRITAS] },
      ]),
    ).toEqual([{ posicion: 3, unidad: 1, productoId: BIFE, opcionIds: [FRITAS] }]);
  });

  it("una unidad de un lugar que la versión no tiene: no es de esa versión", () => {
    expect(
      eleccionesDeUnaLineaSellada(CONTENIDO, [
        { posicion: 4, unidad: 1, productoId: COLA, opcionIds: [] },
      ]),
    ).toBeNull();
  });
});
