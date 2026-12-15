/**
 * 0189: un plato de lista que ofrece varias medidas para que el cliente elija una al vender (dueño, 15/12/2026: «cuesta lo mismo con cualquier medida»).
 * Aparte de `conjuntos.test.ts` para no pasar el tope de líneas.
 */
import { describe, expect, it } from "vitest";
import {
  MAXIMO_DE_MEDIDAS_A_ELEGIR,
  MINIMO_DE_MEDIDAS_A_ELEGIR,
  elegiblesDeLugar,
  validarContenidoDeConjunto,
  validarPlatoDeLista,
  type CandidatoDeLugar,
  type ComponenteDeConjunto,
  type PlatoDeLista,
  type ProductoParaElCombo,
} from "./conjuntos";
import { grupoDeEleccionesId, opcionId, productoId, seccionDeCartaId } from "./identificadores";

const SECCION = seccionDeCartaId("seccion-cafeteria");
const CHICO = opcionId("o-chico");
const MEDIANO = opcionId("o-mediano");
const GRANDE = opcionId("o-grande");
const RETIRADO = opcionId("o-retirado");
const CAFE = productoId("p");

const plato = (cambios: Partial<PlatoDeLista> = {}): PlatoDeLista => ({
  productoId: CAFE,
  varianteOpcionId: null,
  opcionIds: [],
  medidas: [],
  ...cambios,
});
const lugar = (p: PlatoDeLista): ComponenteDeConjunto => ({
  tipo: "ELECCION_EN_SECCION",
  cantidad: 1,
  seccionDeCartaId: SECCION,
  platos: [p],
});
const medidasInvalidas = {
  ok: false,
  error: { codigo: "MEDIDAS_INVALIDAS", posicion: 1, productoId: CAFE },
};

describe("validarContenidoDeConjunto: medidas para elegir", () => {
  it("de 2 a 10 medidas distintas, sin medida fijada, se aceptan tal cual", () => {
    const dos = [lugar(plato({ medidas: [CHICO, MEDIANO] }))];
    expect(validarContenidoDeConjunto(dos)).toEqual({ ok: true, valor: dos });
    const diez = [
      lugar(
        plato({
          medidas: Array.from({ length: MAXIMO_DE_MEDIDAS_A_ELEGIR }, (_, i) => opcionId(`m${i}`)),
        }),
      ),
    ];
    expect(validarContenidoDeConjunto(diez)).toEqual({ ok: true, valor: diez });
    expect(MINIMO_DE_MEDIDAS_A_ELEGIR).toBe(2);
    expect(MAXIMO_DE_MEDIDAS_A_ELEGIR).toBe(10);
  });

  it("una sola medida, once, una repetida o junto con una medida fijada: MEDIDAS_INVALIDAS", () => {
    for (const p of [
      plato({ medidas: [CHICO] }),
      plato({
        medidas: Array.from({ length: MAXIMO_DE_MEDIDAS_A_ELEGIR + 1 }, (_, i) =>
          opcionId(`m${i}`),
        ),
      }),
      plato({ medidas: [CHICO, CHICO] }),
      plato({ medidas: [CHICO, MEDIANO, CHICO] }),
      plato({ varianteOpcionId: GRANDE, medidas: [CHICO, MEDIANO] }),
    ]) {
      expect(validarContenidoDeConjunto([lugar(p)]), JSON.stringify(p)).toEqual(medidasInvalidas);
    }
  });
});

const GRUPO_MEDIDA = grupoDeEleccionesId("g-medida");
const cafe = (activo = true): ProductoParaElCombo => ({
  productoId: CAFE,
  esConjunto: false,
  activo: true,
  seVende: true,
  seccionDeCartaId: SECCION,
  grupos: [
    {
      id: GRUPO_MEDIDA,
      clase: "VARIANTE",
      activo,
      opciones: [
        { id: CHICO, activa: true },
        { id: MEDIANO, activa: true },
        { id: RETIRADO, activa: false },
      ],
    },
  ],
});
const medidaInvalida = {
  ok: false,
  error: { codigo: "CANDIDATO_INVALIDO", posicion: 2, productoId: CAFE, causa: "MEDIDA_INVALIDA" },
};

describe("validarPlatoDeLista: medidas para elegir", () => {
  it("todas medidas activas de su variante activa: entra, sin pedir medida fijada", () => {
    expect(validarPlatoDeLista(2, SECCION, plato({ medidas: [CHICO, MEDIANO] }), cafe())).toEqual({
      ok: true,
      valor: null,
    });
  });

  it("una medida retirada, ajena o de una variante pausada: MEDIDA_INVALIDA", () => {
    expect(validarPlatoDeLista(2, SECCION, plato({ medidas: [CHICO, RETIRADO] }), cafe())).toEqual(
      medidaInvalida,
    );
    expect(validarPlatoDeLista(2, SECCION, plato({ medidas: [GRANDE, CHICO] }), cafe())).toEqual(
      medidaInvalida,
    );
    expect(
      validarPlatoDeLista(2, SECCION, plato({ medidas: [CHICO, MEDIANO] }), cafe(false)),
    ).toEqual(medidaInvalida);
  });
});

const candidato = (cambios: Partial<CandidatoDeLugar> = {}): CandidatoDeLugar => ({
  productoId: CAFE,
  esConjunto: false,
  activo: true,
  seVende: true,
  seccionDeCartaId: SECCION,
  medidasConPrecio: [CHICO, MEDIANO],
  tieneMedidas: true,
  conPrecioVigente: false,
  oculto: false,
  ...cambios,
});

describe("elegiblesDeLugar: medidas para elegir", () => {
  it("un elegible por cada medida ofrecida con precio, en el orden de la lista; la que no tiene precio no entra", () => {
    expect(
      elegiblesDeLugar(SECCION, [plato({ medidas: [MEDIANO, GRANDE, CHICO] })], [candidato()]),
    ).toEqual([
      { productoId: CAFE, varianteOpcionId: MEDIANO },
      { productoId: CAFE, varianteOpcionId: CHICO },
    ]);
  });

  it("si hoy el plato no tiene medidas, ninguna medida ofrecida entra", () => {
    expect(
      elegiblesDeLugar(
        SECCION,
        [plato({ medidas: [CHICO, MEDIANO] })],
        [candidato({ tieneMedidas: false, medidasConPrecio: [], conPrecioVigente: true })],
      ),
    ).toEqual([]);
  });

  it("un plato oculto no entra con ninguna de sus medidas", () => {
    expect(
      elegiblesDeLugar(
        SECCION,
        [plato({ medidas: [CHICO, MEDIANO] })],
        [candidato({ oculto: true })],
      ),
    ).toEqual([]);
  });
});
