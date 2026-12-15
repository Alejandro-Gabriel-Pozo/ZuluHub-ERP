import { describe, expect, it } from "vitest";
import type { ProductoParaVender } from "../../src/modulos/catalogo/publico";
import {
  alternarMedida,
  alternarPlato,
  alternarSeccionEntera,
  cambiarCantidadDeLaSeccion,
  cambiarCantidadDelPlato,
  estadoDeLaSeccion,
  estadoInicial,
  fijarModo,
  fijarOpcion,
  lugaresDeLaPromocion,
  pedidoDeLaPromocion,
  precioParaEnviar,
  resumenDeLaPromocion,
  sePuedeGuardar,
  type CartaParaArmar,
  type EstadoDeLaPromocion,
} from "../../apps/web/ui/plantillas/promociones/modelo-de-promocion";

const plato = (
  id: string,
  seccionId: string,
  cambios: Partial<ProductoParaVender> = {},
): ProductoParaVender => ({
  id,
  nombre: id,
  codigo: null,
  codigoDeBarras: null,
  seccionId,
  unidadDeVentaId: "UNIDAD",
  pasoMinimo: "1",
  porcionesOfrecidas: [],
  precio: { tipo: "BASE", importe: "1000" },
  variante: null,
  grupos: [],
  familia: null,
  nombreEnLaFamilia: null,
  posicionEnLaFamilia: null,
  ...cambios,
});
const medidas = (...ids: string[]) => ({
  grupoId: "g-medida",
  nombre: "Tamaño",
  esTamano: true,
  opciones: ids.map((id) => ({ id, nombre: id.toUpperCase(), precio: "100" })),
});
const guarnicion = {
  id: "g-gu",
  clase: "INCLUIDA" as const,
  nombre: "Guarnición",
  obligatorio: false,
  admiteVarias: false,
  opciones: [
    { id: "fritas", nombre: "Papas fritas", recargo: "0" },
    { id: "pure", nombre: "Puré", recargo: "0" },
  ],
};
const adicional = { ...guarnicion, id: "g-ad", clase: "ADICIONAL" as const };

const CARTA: CartaParaArmar = {
  secciones: [
    { id: "s-platos", nombre: "Platos" },
    { id: "s-bebidas", nombre: "Bebidas" },
    { id: "s-cafes", nombre: "Cafés" },
  ],
  productos: [
    plato("pechuga", "s-platos", { grupos: [guarnicion, adicional] }),
    plato("milanesa", "s-platos"),
    plato("gaseosa", "s-bebidas"),
    plato("agua", "s-bebidas"),
    plato("cafe", "s-cafes", {
      variante: medidas("chico", "mediano", "grande"),
      precio: { tipo: "SEGUN_MEDIDA" },
    }),
    plato("medialuna", "s-cafes"),
  ],
};

const con = (
  e: EstadoDeLaPromocion,
  ...pasos: ((x: EstadoDeLaPromocion) => EstadoDeLaPromocion)[]
) => pasos.reduce((x, paso) => paso(x), e);
const marcar = (s: string, p: string) => (x: EstadoDeLaPromocion) => alternarPlato(x, CARTA, s, p);
const datos = (x: EstadoDeLaPromocion): EstadoDeLaPromocion => ({
  ...x,
  nombre: "Menú",
  precio: "11000",
});

describe("lugaresDeLaPromocion", () => {
  it("sin nada marcado no hay lugares", () => {
    expect(lugaresDeLaPromocion(estadoInicial(), CARTA)).toEqual([]);
  });

  it("toda la sección: un lugar a elegir sin lista, con la cantidad de la sección", () => {
    const e = con(
      estadoInicial(),
      (x) => alternarSeccionEntera(x, CARTA, "s-bebidas"),
      (x) => cambiarCantidadDeLaSeccion(x, "s-bebidas", 1),
    );
    expect(lugaresDeLaPromocion(e, CARTA)).toEqual([
      { tipo: "ELECCION_EN_SECCION", cantidad: 2, seccionDeCartaId: "s-bebidas", platos: [] },
    ]);
  });

  it("un plato sin opciones ni medidas va fijo; con una sola medida, fijo con esa medida", () => {
    const e = con(estadoInicial(), marcar("s-platos", "milanesa"), marcar("s-cafes", "cafe"), (x) =>
      alternarMedida(x, CARTA, "s-cafes", "cafe", "mediano"),
    );
    expect(lugaresDeLaPromocion(e, CARTA)).toEqual([
      { tipo: "FIJO", cantidad: 1, productoId: "milanesa", varianteOpcionId: null },
      { tipo: "FIJO", cantidad: 1, productoId: "cafe", varianteOpcionId: "mediano" },
    ]);
  });

  it("un plato con una opción decidida es una lista de ese plato (el fijo no guarda opciones); una opción de un grupo ajeno o «sin elegir» no cuenta", () => {
    const base = con(estadoInicial(), marcar("s-platos", "pechuga"));
    expect(
      lugaresDeLaPromocion(fijarOpcion(base, "s-platos", "pechuga", "g-gu", "fritas"), CARTA),
    ).toEqual([
      {
        tipo: "ELECCION_EN_SECCION",
        cantidad: 1,
        seccionDeCartaId: "s-platos",
        platos: [
          { productoId: "pechuga", varianteOpcionId: null, opcionIds: ["fritas"], medidas: [] },
        ],
      },
    ]);
    for (const [grupo, opcion] of [
      ["g-gu", ""],
      ["g-gu", "no-existe"],
      ["g-ad", "fritas"],
    ] as const) {
      expect(
        lugaresDeLaPromocion(fijarOpcion(base, "s-platos", "pechuga", grupo, opcion), CARTA),
        `${grupo}:${opcion}`,
      ).toEqual([{ tipo: "FIJO", cantidad: 1, productoId: "pechuga", varianteOpcionId: null }]);
    }
  });

  it("un plato con dos o más medidas las ofrece para elegir, sin medida fija, en el orden de la ficha", () => {
    const e = con(
      estadoInicial(),
      marcar("s-cafes", "cafe"),
      (x) => alternarMedida(x, CARTA, "s-cafes", "cafe", "mediano"),
      (x) => alternarMedida(x, CARTA, "s-cafes", "cafe", "chico"),
    );
    expect(lugaresDeLaPromocion(e, CARTA)).toEqual([
      {
        tipo: "ELECCION_EN_SECCION",
        cantidad: 1,
        seccionDeCartaId: "s-cafes",
        platos: [
          {
            productoId: "cafe",
            varianteOpcionId: null,
            opcionIds: [],
            medidas: ["chico", "mediano"],
          },
        ],
      },
    ]);
  });

  it("dos o más platos «Elige uno»: un lugar con la lista y la cantidad de la sección; «Van todos»: un lugar por plato con su cantidad", () => {
    const base = con(estadoInicial(), marcar("s-bebidas", "gaseosa"), marcar("s-bebidas", "agua"));
    expect(lugaresDeLaPromocion(cambiarCantidadDeLaSeccion(base, "s-bebidas", 1), CARTA)).toEqual([
      {
        tipo: "ELECCION_EN_SECCION",
        cantidad: 2,
        seccionDeCartaId: "s-bebidas",
        platos: [
          { productoId: "gaseosa", varianteOpcionId: null, opcionIds: [], medidas: [] },
          { productoId: "agua", varianteOpcionId: null, opcionIds: [], medidas: [] },
        ],
      },
    ]);
    const todos = con(
      base,
      (x) => fijarModo(x, "s-bebidas", "todos"),
      (x) => cambiarCantidadDelPlato(x, "s-bebidas", "agua", 2),
    );
    expect(lugaresDeLaPromocion(todos, CARTA)).toEqual([
      { tipo: "FIJO", cantidad: 1, productoId: "gaseosa", varianteOpcionId: null },
      { tipo: "FIJO", cantidad: 3, productoId: "agua", varianteOpcionId: null },
    ]);
  });

  it("los lugares salen en el orden de las secciones de la carta, no en el que se marcaron", () => {
    const e = con(estadoInicial(), marcar("s-cafes", "medialuna"), marcar("s-platos", "milanesa"));
    expect(
      lugaresDeLaPromocion(e, CARTA).map((l) => (l.tipo === "FIJO" ? l.productoId : "x")),
    ).toEqual(["milanesa", "medialuna"]);
  });
});

describe("las cantidades", () => {
  it("van de 1 a 9: restar en 1 o sumar en 9 no cambia nada", () => {
    let e = estadoInicial();
    expect(cambiarCantidadDeLaSeccion(e, "s-platos", -1).secciones["s-platos"]?.cantidad).toBe(1);
    for (let i = 0; i < 20; i++) e = cambiarCantidadDeLaSeccion(e, "s-platos", 1);
    expect(e.secciones["s-platos"]?.cantidad).toBe(9);
    const m = con(estadoInicial(), marcar("s-platos", "milanesa"));
    expect(
      cambiarCantidadDelPlato(m, "s-platos", "milanesa", -1).secciones["s-platos"]?.platos[
        "milanesa"
      ]?.cantidad,
    ).toBe(1);
    expect(
      cambiarCantidadDelPlato(
        cambiarCantidadDelPlato(m, "s-platos", "milanesa", 8),
        "s-platos",
        "milanesa",
        5,
      ).secciones["s-platos"]?.platos["milanesa"]?.cantidad,
    ).toBe(9);
  });

  it("cambiar la cantidad de un plato que no está marcado no hace nada", () => {
    expect(cambiarCantidadDelPlato(estadoInicial(), "s-platos", "milanesa", 1)).toEqual(
      estadoInicial(),
    );
  });
});

describe("la sección entera y los platos sueltos", () => {
  it("tocar un plato con la sección entera la deshace: quedan marcados los demás que entraban (no los que tienen medidas) y se saca el tocado", () => {
    const entera = alternarSeccionEntera(estadoInicial(), CARTA, "s-cafes");
    const e = alternarPlato(entera, CARTA, "s-cafes", "medialuna");
    expect(e.secciones["s-cafes"]?.entera).toBe(false);
    expect(Object.keys(e.secciones["s-cafes"]?.platos ?? {})).toEqual([]);
    const otra = alternarPlato(
      alternarSeccionEntera(estadoInicial(), CARTA, "s-platos"),
      CARTA,
      "s-platos",
      "milanesa",
    );
    expect(Object.keys(otra.secciones["s-platos"]?.platos ?? {})).toEqual(["pechuga"]);
  });

  it("marcar la sección entera suelta lo marcado, y volver a tocarla la deja en nada", () => {
    const e = con(estadoInicial(), marcar("s-bebidas", "gaseosa"), (x) =>
      alternarSeccionEntera(x, CARTA, "s-bebidas"),
    );
    expect(estadoDeLaSeccion(e, CARTA, "s-bebidas")).toBe("total");
    expect(e.secciones["s-bebidas"]?.platos).toEqual({});
    expect(
      estadoDeLaSeccion(alternarSeccionEntera(e, CARTA, "s-bebidas"), CARTA, "s-bebidas"),
    ).toBe("nada");
  });

  it("estado de la sección: nada, parcial con platos marcados; desmarcar el último vuelve a nada", () => {
    expect(estadoDeLaSeccion(estadoInicial(), CARTA, "s-bebidas")).toBe("nada");
    const e = con(estadoInicial(), marcar("s-bebidas", "gaseosa"));
    expect(estadoDeLaSeccion(e, CARTA, "s-bebidas")).toBe("parcial");
    expect(estadoDeLaSeccion(marcar("s-bebidas", "gaseosa")(e), CARTA, "s-bebidas")).toBe("nada");
  });
});

describe("las medidas", () => {
  it("en «Van todos» cada plato va con UNA sola medida: pasar a «Van todos» deja la primera y tocar otra reemplaza", () => {
    const base = con(
      estadoInicial(),
      marcar("s-cafes", "cafe"),
      marcar("s-cafes", "medialuna"),
      (x) => alternarMedida(x, CARTA, "s-cafes", "cafe", "chico"),
      (x) => alternarMedida(x, CARTA, "s-cafes", "cafe", "grande"),
    );
    expect(base.secciones["s-cafes"]?.platos["cafe"]?.medidas).toEqual(["chico", "grande"]);
    const todos = fijarModo(base, "s-cafes", "todos");
    expect(todos.secciones["s-cafes"]?.platos["cafe"]?.medidas).toEqual(["chico"]);
    expect(
      alternarMedida(todos, CARTA, "s-cafes", "cafe", "mediano").secciones["s-cafes"]?.platos[
        "cafe"
      ]?.medidas,
    ).toEqual(["mediano"]);
    expect(fijarModo(todos, "s-cafes", "uno").secciones["s-cafes"]?.modo).toBe("uno");
  });

  it("tocar de nuevo una medida la saca", () => {
    const e = con(estadoInicial(), marcar("s-cafes", "cafe"), (x) =>
      alternarMedida(x, CARTA, "s-cafes", "cafe", "chico"),
    );
    expect(
      alternarMedida(e, CARTA, "s-cafes", "cafe", "chico").secciones["s-cafes"]?.platos["cafe"]
        ?.medidas,
    ).toEqual([]);
  });

  it("un plato con medidas sin tocar no deja guardar y se marca en el resumen; al tocar una, sí", () => {
    const sin = datos(con(estadoInicial(), marcar("s-cafes", "cafe")));
    expect(sePuedeGuardar(sin, CARTA)).toBe(false);
    expect(resumenDeLaPromocion(sin, CARTA)[0]?.partes[0]?.faltaLaMedida).toBe(true);
    const con1 = alternarMedida(sin, CARTA, "s-cafes", "cafe", "chico");
    expect(sePuedeGuardar(con1, CARTA)).toBe(true);
    expect(resumenDeLaPromocion(con1, CARTA)[0]?.partes[0]).toEqual({
      nombre: "cafe",
      medidas: ["CHICO"],
      opciones: [],
      faltaLaMedida: false,
    });
  });
});

describe("sePuedeGuardar", () => {
  const armada = datos(con(estadoInicial(), marcar("s-platos", "milanesa")));

  it("pide nombre, un precio con forma de importe y al menos un lugar", () => {
    expect(sePuedeGuardar(armada, CARTA)).toBe(true);
    expect(sePuedeGuardar({ ...armada, nombre: "   " }, CARTA)).toBe(false);
    expect(sePuedeGuardar(datos(estadoInicial()), CARTA)).toBe(false);
    for (const precio of ["", "abc", "1.234,5", "-5", "10,999", "1e5", " "]) {
      expect(sePuedeGuardar({ ...armada, precio }, CARTA), precio).toBe(false);
    }
    for (const precio of ["11000", "11000,5", "11000.50", " 99 "]) {
      expect(sePuedeGuardar({ ...armada, precio }, CARTA), precio).toBe(true);
    }
  });
});

describe("el pedido y el resumen", () => {
  it("el pedido lleva las claves, el nombre sin espacios sobrantes, el precio con punto y los lugares", () => {
    const e = { ...armadaConDatos(), nombre: "  Menú  ", precio: "11000,50" };
    expect(precioParaEnviar(" 11000,50 ")).toBe("11000.50");
    expect(pedidoDeLaPromocion(e, CARTA, { id: "a", precioId: "b", versionId: "c" })).toEqual({
      id: "a",
      precioId: "b",
      versionId: "c",
      nombre: "Menú",
      precio: "11000.50",
      componentes: [{ tipo: "FIJO", cantidad: 1, productoId: "milanesa", varianteOpcionId: null }],
    });
  });

  it("el resumen: sección entera, un plato fijo, «Elige uno» con sus partes y «Van todos» con un renglón por plato", () => {
    const e = con(
      estadoInicial(),
      (x) => alternarSeccionEntera(x, CARTA, "s-bebidas"),
      marcar("s-platos", "pechuga"),
      (x) => fijarOpcion(x, "s-platos", "pechuga", "g-gu", "pure"),
      marcar("s-cafes", "cafe"),
      marcar("s-cafes", "medialuna"),
      (x) => alternarMedida(x, CARTA, "s-cafes", "cafe", "chico"),
    );
    expect(resumenDeLaPromocion(e, CARTA)).toEqual([
      {
        cantidad: 1,
        titulo: "pechuga",
        marca: null,
        partes: [{ nombre: "pechuga", medidas: [], opciones: ["Puré"], faltaLaMedida: false }],
      },
      { cantidad: 1, titulo: "Bebidas", marca: "TODA_LA_SECCION", partes: [] },
      {
        cantidad: 1,
        titulo: "Cafés",
        marca: "ELIGE_UNO",
        partes: [
          { nombre: "cafe", medidas: ["CHICO"], opciones: [], faltaLaMedida: false },
          { nombre: "medialuna", medidas: [], opciones: [], faltaLaMedida: false },
        ],
      },
    ]);
    const todos = fijarModo(
      cambiarCantidadDelPlato(e, "s-cafes", "medialuna", 1),
      "s-cafes",
      "todos",
    );
    expect(resumenDeLaPromocion(todos, CARTA).map((r) => [r.titulo, r.cantidad])).toEqual([
      ["pechuga", 1],
      ["Bebidas", 1],
      ["cafe", 1],
      ["medialuna", 2],
    ]);
  });
});

function armadaConDatos() {
  return datos(con(estadoInicial(), marcar("s-platos", "milanesa")));
}
