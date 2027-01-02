import { describe, expect, it } from "vitest";
import type { EntradaDeCrearConjunto } from "../modulos/catalogo/publico";
import { errorDeContenidoDePromocion } from "./errores-de-promocion";

/**
 * Del rechazo de contenido del dominio al código público con SOLO posiciones (DEC-CAT-064). Previene: el genérico para cualquier rechazo, una posición que no es la del pedido, un nombre en el error y un
 * plato inventado cuando no está en el pedido.
 */
const A = "0b9f6a1e-2c3d-4e5f-8a7b-9c0d1e2f3a4b";
const B = "1c0a7b2f-3d4e-4f60-9b8c-0d1e2f3a4b5c";
const C = "2d1b8c3a-4e5f-4071-8c9d-1e2f3a4b5c6d";
const SECCION = "3e2c9d4b-5f60-4182-9dae-2f3a4b5c6d7e";
const plato = (productoId: string) => ({
  productoId,
  varianteOpcionId: null,
  opcionIds: [],
  medidas: [],
});
const COMPONENTES: EntradaDeCrearConjunto["componentes"] = [
  { tipo: "FIJO", cantidad: 1, productoId: A },
  {
    tipo: "ELECCION_EN_SECCION",
    cantidad: 1,
    seccionDeCartaId: SECCION,
    platos: [plato(B), plato(C)],
  },
];

describe("el rechazo de contenido de una promoción", () => {
  it.each(["PLATO_REPETIDO", "DEMASIADAS_OPCIONES", "OPCION_REPETIDA", "MEDIDAS_INVALIDAS"])(
    "%s de un plato de la lista dice el lugar y la posición del plato dentro del lugar",
    (codigo) => {
      expect(
        errorDeContenidoDePromocion({ codigo, posicion: 2, productoId: C }, COMPONENTES),
      ).toEqual({
        codigo: "CATALOGO_PROMOCION_PLATO_INVALIDO",
        parametros: { lugar: "2", plato: "2" },
      });
    },
  );

  it.each(["CANDIDATO_INVALIDO", "OPCION_PREDEFINIDA_INVALIDA"])(
    "%s (del lugar) también dice qué plato",
    (codigo) => {
      expect(
        errorDeContenidoDePromocion(
          { codigo, posicion: 2, productoId: B, causa: "X" },
          COMPONENTES,
        ),
      ).toEqual({
        codigo: "CATALOGO_PROMOCION_PLATO_INVALIDO",
        parametros: { lugar: "2", plato: "1" },
      });
    },
  );

  it.each([
    "CANTIDAD_INVALIDA",
    "DEMASIADOS_PLATOS",
    "LISTA_CON_POCOS_PLATOS",
    "COMPONENTE_INVALIDO",
  ])("%s dice solo el lugar", (codigo) => {
    expect(errorDeContenidoDePromocion({ codigo, posicion: 1 }, COMPONENTES)).toEqual({
      codigo: "CATALOGO_PROMOCION_LUGAR_INVALIDO",
      parametros: { lugar: "1" },
    });
  });

  it("un plato que no está en ese lugar del pedido, o un lugar fijo, baja a «el lugar»: nunca un plato inventado", () => {
    expect(
      errorDeContenidoDePromocion(
        { codigo: "CANDIDATO_INVALIDO", posicion: 2, productoId: A },
        COMPONENTES,
      ),
    ).toEqual({ codigo: "CATALOGO_PROMOCION_LUGAR_INVALIDO", parametros: { lugar: "2" } });
    expect(
      errorDeContenidoDePromocion(
        { codigo: "COMPONENTE_INVALIDO", posicion: 1, causa: "X" },
        COMPONENTES,
      ),
    ).toEqual({ codigo: "CATALOGO_PROMOCION_LUGAR_INVALIDO", parametros: { lugar: "1" } });
    expect(
      errorDeContenidoDePromocion(
        { codigo: "PLATO_REPETIDO", posicion: 1, productoId: A },
        COMPONENTES,
      ),
    ).toEqual({ codigo: "CATALOGO_PROMOCION_LUGAR_INVALIDO", parametros: { lugar: "1" } });
  });

  it.each([
    ["una posición que no existe en el pedido", { codigo: "CANTIDAD_INVALIDA", posicion: 3 }],
    ["una posición en cero", { codigo: "CANTIDAD_INVALIDA", posicion: 0 }],
    ["una posición con decimales", { codigo: "CANTIDAD_INVALIDA", posicion: 1.5 }],
    ["una posición que es texto", { codigo: "CANTIDAD_INVALIDA", posicion: "1" }],
    ["sin componentes", { codigo: "CONJUNTO_SIN_COMPONENTES" }],
    ["demasiados lugares", { codigo: "DEMASIADOS_LUGARES" }],
    ["un código que no es de contenido", { codigo: "OTRO", posicion: 1 }],
    ["un texto", "PRODUCTO_NO_ENCONTRADO"],
    ["nulo", null],
  ])("%s no se traduce (el llamador sigue por el camino común)", (_caso, error) => {
    expect(errorDeContenidoDePromocion(error, COMPONENTES)).toBeNull();
  });

  it("el resultado no trae nombres ni identificadores: solo las posiciones", () => {
    const r = errorDeContenidoDePromocion(
      { codigo: "PLATO_REPETIDO", posicion: 2, productoId: B },
      COMPONENTES,
    );
    expect(Object.keys(r?.parametros ?? {}).sort()).toEqual(["lugar", "plato"]);
    expect(JSON.stringify(r)).not.toContain(B);
  });
});

describe("un servicio en una promoción", () => {
  it("una sección de solo servicios lo dice así", () => {
    expect(
      errorDeContenidoDePromocion(
        { codigo: "COMPONENTE_INVALIDO", posicion: 1, causa: "SOLO_SERVICIOS" },
        [{ tipo: "ELECCION_EN_SECCION" }] as unknown as Parameters<
          typeof errorDeContenidoDePromocion
        >[1],
      ),
    ).toEqual({ codigo: "CATALOGO_PROMOCION_SOLO_SERVICIOS", parametros: { lugar: "1" } });
  });

  it("dice el motivo y el lugar, no «no está completo»", () => {
    expect(
      errorDeContenidoDePromocion(
        { codigo: "COMPONENTE_INVALIDO", posicion: 1, causa: "ES_SERVICIO" },
        [{ tipo: "FIJO" }] as unknown as Parameters<typeof errorDeContenidoDePromocion>[1],
      ),
    ).toEqual({ codigo: "CATALOGO_PROMOCION_CON_SERVICIO", parametros: { lugar: "1" } });
  });
});
