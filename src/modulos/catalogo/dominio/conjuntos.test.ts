import { describe, expect, it } from "vitest";
import {
  CANTIDAD_MAXIMA_DE_COMPONENTE,
  CANTIDAD_MINIMA_DE_COMPONENTE,
  MAXIMO_DE_LUGARES,
  MAXIMO_DE_OPCIONES_PREDEFINIDAS,
  MAXIMO_DE_PLATOS_POR_LISTA,
  elegiblesDeLugar,
  validarContenidoDeConjunto,
  validarLugarFijo,
  validarPlatoDeLista,
  type CandidatoDeLugar,
  type ComponenteDeConjunto,
  type PlatoDeLista,
  type ProductoParaElCombo,
} from "./conjuntos";
import { grupoDeEleccionesId, opcionId, productoId, seccionDeCartaId } from "./identificadores";

const SECCION = seccionDeCartaId("seccion-bebidas");
const OTRA = seccionDeCartaId("seccion-postres");
const fijo = (cantidad: number): ComponenteDeConjunto => ({
  tipo: "FIJO",
  cantidad,
  productoId: productoId("p-funghi"),
  varianteOpcionId: null,
});
const plato = (id: string, cambios: Partial<PlatoDeLista> = {}): PlatoDeLista => ({
  productoId: productoId(id),
  varianteOpcionId: null,
  opcionIds: [],
  medidas: [],
  ...cambios,
});
const eleccion = (
  cantidad: number,
  platos: readonly PlatoDeLista[] = [],
): ComponenteDeConjunto => ({
  tipo: "ELECCION_EN_SECCION",
  cantidad,
  seccionDeCartaId: SECCION,
  platos,
});
const ids = (prefijo: string, n: number) => Array.from({ length: n }, (_, i) => `${prefijo}-${i}`);

describe("validarContenidoDeConjunto", () => {
  it("un combo sin componentes no se guarda", () => {
    expect(validarContenidoDeConjunto([])).toEqual({
      ok: false,
      error: { codigo: "CONJUNTO_SIN_COMPONENTES" },
    });
  });

  it("acepta las cantidades enteras de 1 a 9, fijas y a elegir, con y sin lista, y devuelve el mismo contenido", () => {
    const contenido = [
      fijo(CANTIDAD_MINIMA_DE_COMPONENTE),
      eleccion(CANTIDAD_MAXIMA_DE_COMPONENTE),
      eleccion(2, [plato("a", { opcionIds: [opcionId("o1"), opcionId("o2")] }), plato("b")]),
      {
        tipo: "FIJO",
        cantidad: 2,
        productoId: productoId("p-cafe"),
        varianteOpcionId: opcionId("o-chico"),
      } as const,
    ];
    expect(validarContenidoDeConjunto(contenido)).toEqual({ ok: true, valor: contenido });
  });

  it("rechaza cantidad 0, 10, negativa, con decimales y no numérica, y dice en qué posición (desde 1)", () => {
    for (const cantidad of [0, 10, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(validarContenidoDeConjunto([fijo(1), eleccion(cantidad)]), String(cantidad)).toEqual({
        ok: false,
        error: { codigo: "CANTIDAD_INVALIDA", posicion: 2 },
      });
    }
    expect(validarContenidoDeConjunto([fijo(0)])).toEqual({
      ok: false,
      error: { codigo: "CANTIDAD_INVALIDA", posicion: 1 },
    });
  });

  it("hasta MAXIMO_DE_LUGARES lugares; uno más, DEMASIADOS_LUGARES", () => {
    const lugares = Array.from({ length: MAXIMO_DE_LUGARES }, () => fijo(1));
    expect(validarContenidoDeConjunto(lugares).ok).toBe(true);
    expect(validarContenidoDeConjunto([...lugares, fijo(1)])).toEqual({
      ok: false,
      error: { codigo: "DEMASIADOS_LUGARES" },
    });
  });

  it("hasta MAXIMO_DE_PLATOS_POR_LISTA platos por lista; uno más, DEMASIADOS_PLATOS con la posición", () => {
    const platos = ids("p", MAXIMO_DE_PLATOS_POR_LISTA).map((id) => plato(id));
    expect(validarContenidoDeConjunto([eleccion(1, platos)]).ok).toBe(true);
    expect(
      validarContenidoDeConjunto([fijo(1), eleccion(1, [...platos, plato("uno-mas")])]),
    ).toEqual({
      ok: false,
      error: { codigo: "DEMASIADOS_PLATOS", posicion: 2 },
    });
  });

  it("un plato repetido en la misma lista no se guarda; el mismo plato en dos lugares sí (2×1, §11.1)", () => {
    expect(validarContenidoDeConjunto([eleccion(1, [plato("a"), plato("b"), plato("a")])])).toEqual(
      {
        ok: false,
        error: { codigo: "PLATO_REPETIDO", posicion: 1, productoId: "a" },
      },
    );
    expect(
      validarContenidoDeConjunto([eleccion(1, [plato("a")]), eleccion(1, [plato("a")])]).ok,
    ).toBe(true);
  });

  it("hasta MAXIMO_DE_OPCIONES_PREDEFINIDAS opciones por plato, sin repetir", () => {
    const opciones = ids("o", MAXIMO_DE_OPCIONES_PREDEFINIDAS).map(opcionId);
    expect(
      validarContenidoDeConjunto([eleccion(1, [plato("a", { opcionIds: opciones })])]).ok,
    ).toBe(true);
    expect(
      validarContenidoDeConjunto([
        eleccion(1, [plato("a", { opcionIds: [...opciones, opcionId("otra")] })]),
      ]),
    ).toEqual({
      ok: false,
      error: { codigo: "DEMASIADAS_OPCIONES", posicion: 1, productoId: "a" },
    });
    expect(
      validarContenidoDeConjunto([
        eleccion(1, [plato("a", { opcionIds: [opcionId("x"), opcionId("x")] })]),
      ]),
    ).toEqual({ ok: false, error: { codigo: "OPCION_REPETIDA", posicion: 1, productoId: "a" } });
  });

  it("los topes son los de DEC-CAT-054 y la base (0181)", () => {
    expect([
      CANTIDAD_MINIMA_DE_COMPONENTE,
      CANTIDAD_MAXIMA_DE_COMPONENTE,
      MAXIMO_DE_LUGARES,
      MAXIMO_DE_PLATOS_POR_LISTA,
      MAXIMO_DE_OPCIONES_PREDEFINIDAS,
    ]).toEqual([1, 9, 20, 50, 20]);
  });
});

const GRUPO_MEDIDA = grupoDeEleccionesId("g-medida");
const GRUPO_GUARNICION = grupoDeEleccionesId("g-guarnicion");
const GRUPO_SALSA = grupoDeEleccionesId("g-salsa");
const GRUPO_EXTRAS = grupoDeEleccionesId("g-extras");
const CHICO = opcionId("o-chico");
const MEDIANO = opcionId("o-mediano");
const RETIRADO = opcionId("o-retirado");
const FRITAS = opcionId("o-fritas");
const PURE = opcionId("o-pure");
const SALSA = opcionId("o-salsa");
const HUEVO = opcionId("o-huevo");

const producto = (cambios: Partial<ProductoParaElCombo> = {}): ProductoParaElCombo => ({
  productoId: productoId("p"),
  esConjunto: false,
  activo: true,
  seVende: true,
  seccionDeCartaId: SECCION,
  grupos: [],
  ...cambios,
});
const conMedidas = (activo = true): ProductoParaElCombo["grupos"][number] => ({
  id: GRUPO_MEDIDA,
  clase: "VARIANTE",
  activo,
  opciones: [
    { id: CHICO, activa: true },
    { id: MEDIANO, activa: true },
    { id: RETIRADO, activa: false },
  ],
});
const guarnicion: ProductoParaElCombo["grupos"][number] = {
  id: GRUPO_GUARNICION,
  clase: "INCLUIDA",
  activo: true,
  opciones: [
    { id: FRITAS, activa: true },
    { id: PURE, activa: true },
  ],
};
const salsa: ProductoParaElCombo["grupos"][number] = {
  id: GRUPO_SALSA,
  clase: "INCLUIDA",
  activo: true,
  opciones: [{ id: SALSA, activa: true }],
};
const extras: ProductoParaElCombo["grupos"][number] = {
  id: GRUPO_EXTRAS,
  clase: "ADICIONAL",
  activo: true,
  opciones: [{ id: HUEVO, activa: true }],
};

describe("validarLugarFijo", () => {
  const invalido = (causa: string) => ({
    ok: false,
    error: { codigo: "COMPONENTE_INVALIDO", posicion: 3, causa },
  });

  it("un producto que se vende, sin medidas y sin medida fijada, entra", () => {
    expect(validarLugarFijo(3, null, producto({ grupos: [guarnicion] }))).toEqual({
      ok: true,
      valor: null,
    });
  });

  it("cada causa, en su orden: no existe, es combo, inactivo, no se vende", () => {
    expect(validarLugarFijo(3, null, null)).toEqual(invalido("NO_EXISTE"));
    expect(validarLugarFijo(3, null, producto({ esConjunto: true, activo: false }))).toEqual(
      invalido("ES_CONJUNTO"),
    );
    expect(validarLugarFijo(3, null, producto({ activo: false, seVende: false }))).toEqual(
      invalido("INACTIVO"),
    );
    expect(validarLugarFijo(3, null, producto({ seVende: false }))).toEqual(
      invalido("NO_SE_VENDE"),
    );
  });

  it("con medidas exige una medida activa de su variante activa; sin medidas no admite ninguna", () => {
    const cafe = producto({ grupos: [guarnicion, conMedidas()] });
    expect(validarLugarFijo(3, null, cafe)).toEqual(invalido("TIENE_VARIANTE"));
    expect(validarLugarFijo(3, MEDIANO, cafe)).toEqual({ ok: true, valor: null });
    expect(validarLugarFijo(3, RETIRADO, cafe)).toEqual(invalido("OPCION_NO_ES_TAMANO"));
    expect(validarLugarFijo(3, FRITAS, cafe)).toEqual(invalido("OPCION_NO_ES_TAMANO"));
    expect(validarLugarFijo(3, CHICO, producto({ grupos: [conMedidas(false)] }))).toEqual(
      invalido("OPCION_NO_ES_TAMANO"),
    );
    expect(validarLugarFijo(3, null, producto({ grupos: [conMedidas(false)] }))).toEqual({
      ok: true,
      valor: null,
    });
  });
});

describe("validarPlatoDeLista", () => {
  const candidatoInvalido = (causa: string) => ({
    ok: false,
    error: { codigo: "CANDIDATO_INVALIDO", posicion: 2, productoId: "p", causa },
  });
  const opcionInvalida = (causa: string) => ({
    ok: false,
    error: { codigo: "OPCION_PREDEFINIDA_INVALIDA", posicion: 2, productoId: "p", causa },
  });
  const pechuga = producto({ grupos: [guarnicion, salsa, extras] });

  it("un plato de la sección, que se vende, con una opción INCLUIDA por grupo, entra; uno inactivo también (se pausa a mano)", () => {
    expect(
      validarPlatoDeLista(2, SECCION, plato("p", { opcionIds: [FRITAS, SALSA] }), pechuga),
    ).toEqual({ ok: true, valor: null });
    expect(validarPlatoDeLista(2, SECCION, plato("p"), producto({ activo: false }))).toEqual({
      ok: true,
      valor: null,
    });
  });

  it("cada causa del plato, en su orden", () => {
    expect(validarPlatoDeLista(2, SECCION, plato("p"), null)).toEqual(
      candidatoInvalido("NO_EXISTE"),
    );
    expect(
      validarPlatoDeLista(2, SECCION, plato("p"), producto({ esConjunto: true, seVende: false })),
    ).toEqual(candidatoInvalido("ES_CONJUNTO"));
    expect(
      validarPlatoDeLista(
        2,
        SECCION,
        plato("p"),
        producto({ seVende: false, seccionDeCartaId: OTRA }),
      ),
    ).toEqual(candidatoInvalido("NO_SE_VENDE"));
    expect(
      validarPlatoDeLista(2, SECCION, plato("p"), producto({ seccionDeCartaId: OTRA })),
    ).toEqual(candidatoInvalido("NO_ES_DE_LA_SECCION"));
    expect(
      validarPlatoDeLista(2, SECCION, plato("p"), producto({ seccionDeCartaId: null })),
    ).toEqual(candidatoInvalido("NO_ES_DE_LA_SECCION"));
  });

  it("la medida: con medidas se fija una activa; sin medidas no se fija ninguna", () => {
    const cafe = producto({ grupos: [conMedidas()] });
    expect(validarPlatoDeLista(2, SECCION, plato("p"), cafe)).toEqual(
      candidatoInvalido("MEDIDA_NO_FIJADA"),
    );
    expect(
      validarPlatoDeLista(2, SECCION, plato("p", { varianteOpcionId: MEDIANO }), cafe),
    ).toEqual({
      ok: true,
      valor: null,
    });
    expect(
      validarPlatoDeLista(2, SECCION, plato("p", { varianteOpcionId: RETIRADO }), cafe),
    ).toEqual(candidatoInvalido("MEDIDA_INVALIDA"));
    expect(
      validarPlatoDeLista(2, SECCION, plato("p", { varianteOpcionId: MEDIANO }), producto()),
    ).toEqual(candidatoInvalido("MEDIDA_INVALIDA"));
    expect(
      validarPlatoDeLista(2, SECCION, plato("p"), producto({ grupos: [conMedidas(false)] })),
    ).toEqual({ ok: true, valor: null });
  });

  it("la opción predefinida: del producto, de un grupo INCLUIDA y una por grupo", () => {
    expect(
      validarPlatoDeLista(2, SECCION, plato("p", { opcionIds: [opcionId("ajena")] }), pechuga),
    ).toEqual(opcionInvalida("NO_ES_DEL_PRODUCTO"));
    expect(validarPlatoDeLista(2, SECCION, plato("p", { opcionIds: [HUEVO] }), pechuga)).toEqual(
      opcionInvalida("ES_ADICIONAL"),
    );
    expect(
      validarPlatoDeLista(
        2,
        SECCION,
        plato("p", { opcionIds: [CHICO] }),
        producto({ grupos: [conMedidas(false)] }),
      ),
    ).toEqual(opcionInvalida("ES_ADICIONAL"));
    expect(
      validarPlatoDeLista(2, SECCION, plato("p", { opcionIds: [FRITAS, PURE] }), pechuga),
    ).toEqual(opcionInvalida("GRUPO_REPETIDO"));
  });
});

const candidato = (id: string, cambios: Partial<CandidatoDeLugar> = {}): CandidatoDeLugar => ({
  productoId: productoId(id),
  esConjunto: false,
  activo: true,
  seVende: true,
  seccionDeCartaId: SECCION,
  medidasConPrecio: [],
  tieneMedidas: false,
  conPrecioVigente: true,
  oculto: false,
  ...cambios,
});
const sinMedida = (id: string) => ({ productoId: id, varianteOpcionId: null });

describe("elegiblesDeLugar sin lista (rige la sección)", () => {
  it("entran los que se venden, activos, de la sección, sin medidas, con precio y no ocultos, en el orden de la entrada", () => {
    expect(elegiblesDeLugar(SECCION, [], [candidato("b"), candidato("a")])).toEqual([
      sinMedida("b"),
      sinMedida("a"),
    ]);
  });

  it("cada condición excluye por sí sola", () => {
    const excluidos: Partial<CandidatoDeLugar>[] = [
      { esConjunto: true },
      { activo: false },
      { seVende: false },
      { seccionDeCartaId: OTRA },
      { seccionDeCartaId: null },
      { tieneMedidas: true, medidasConPrecio: [MEDIANO] },
      { conPrecioVigente: false },
      { oculto: true },
    ];
    for (const cambio of excluidos) {
      expect(
        elegiblesDeLugar(SECCION, [], [candidato("x", cambio)]),
        JSON.stringify(cambio),
      ).toEqual([]);
    }
  });

  it("sin candidatos no hay elegibles", () => {
    expect(elegiblesDeLugar(SECCION, [], [])).toEqual([]);
  });
});

describe("elegiblesDeLugar con lista (§11)", () => {
  it("solo los platos de la lista, en el orden de la lista, aunque la sección tenga otros", () => {
    const lista = [plato("c"), plato("a")];
    expect(
      elegiblesDeLugar(SECCION, lista, [candidato("a"), candidato("b"), candidato("c")]),
    ).toEqual([sinMedida("c"), sinMedida("a")]);
  });

  it("un plato con medidas entra con la medida fijada si esa medida tiene precio; sin precio en esa medida, no", () => {
    const cafe = candidato("cafe", {
      tieneMedidas: true,
      medidasConPrecio: [MEDIANO],
      conPrecioVigente: false,
    });
    expect(
      elegiblesDeLugar(SECCION, [plato("cafe", { varianteOpcionId: MEDIANO })], [cafe]),
    ).toEqual([{ productoId: "cafe", varianteOpcionId: MEDIANO }]);
    expect(elegiblesDeLugar(SECCION, [plato("cafe", { varianteOpcionId: CHICO })], [cafe])).toEqual(
      [],
    );
    expect(elegiblesDeLugar(SECCION, [plato("cafe")], [cafe])).toEqual([]);
  });

  it("con varias medidas con precio, entra la fijada aunque no sea la primera", () => {
    const cafe = candidato("cafe", { tieneMedidas: true, medidasConPrecio: [CHICO, MEDIANO] });
    expect(
      elegiblesDeLugar(SECCION, [plato("cafe", { varianteOpcionId: MEDIANO })], [cafe]),
    ).toEqual([{ productoId: "cafe", varianteOpcionId: MEDIANO }]);
  });

  it("un plato que hoy no tiene medidas entra solo si la lista no le fijó ninguna", () => {
    expect(
      elegiblesDeLugar(SECCION, [plato("a", { varianteOpcionId: MEDIANO })], [candidato("a")]),
    ).toEqual([]);
    expect(
      elegiblesDeLugar(SECCION, [plato("a")], [candidato("a", { conPrecioVigente: false })]),
    ).toEqual([]);
  });

  it("cada condición de siempre excluye también dentro de la lista, y un plato que no llega no entra", () => {
    const excluidos: Partial<CandidatoDeLugar>[] = [
      { esConjunto: true },
      { activo: false },
      { seVende: false },
      { seccionDeCartaId: OTRA },
      { oculto: true },
    ];
    for (const cambio of excluidos) {
      expect(
        elegiblesDeLugar(SECCION, [plato("x")], [candidato("x", cambio)]),
        JSON.stringify(cambio),
      ).toEqual([]);
    }
    expect(elegiblesDeLugar(SECCION, [plato("fantasma")], [candidato("x")])).toEqual([]);
  });
});
