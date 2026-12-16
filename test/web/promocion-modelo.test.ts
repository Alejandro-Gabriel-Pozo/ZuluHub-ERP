import { describe, expect, it } from "vitest";
import type { ErrorPublico } from "../../src/capacidades/experiencia/respuesta";
import {
  dondeFalla,
  lugaresDeLaPromocion,
  pedidoDeLaPromocion,
  precioParaEnviar,
  rechazoConNombres,
  resumenDeLaPromocion,
  sePuedeGuardar,
} from "../../apps/web/ui/plantillas/promociones/armado-de-la-promocion";
import { pedidoDeEdicion } from "../../apps/web/ui/plantillas/promociones/pedido-de-edicion";
import {
  agregarLista,
  alternarMedida,
  alternarPlato,
  alternarPlatoDeLista,
  cambiarCantidadDeLista,
  entraEnLaLista,
  MAXIMO_DE_PLATOS_DE_LA_LISTA,
  quitarLista,
  alternarSeccionEntera,
  cambiarCantidadDeLaSeccion,
  cambiarCantidadDelPlato,
  estadoDeLaSeccion,
  estadoInicial,
  fijarModo,
  fijarOpcion,
  RUTA_DE_NUEVA_PROMOCION,
  seccionDe,
  type CartaParaArmar,
  type EstadoDeLaPromocion,
  type ProductoParaArmar,
} from "../../apps/web/ui/plantillas/promociones/modelo-de-promocion";

const plato = (
  id: string,
  seccionId: string,
  cambios: Partial<ProductoParaArmar> = {},
): ProductoParaArmar => ({
  id,
  nombre: id,
  seccionId,
  precio: { tipo: "BASE", importe: "1000" },
  variante: null,
  grupos: [],
  ...cambios,
});
const medidas = (...ids: string[]) => ({
  opciones: ids.map((id) => ({ id, nombre: id.toUpperCase(), precio: "100" })),
});
const guarnicion = {
  id: "g-gu",
  clase: "INCLUIDA" as const,
  nombre: "Guarnición",
  opciones: [
    { id: "fritas", nombre: "Papas fritas" },
    { id: "pure", nombre: "Puré" },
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

describe("lo que no se ve en los otros casos", () => {
  it("la ruta de «Nueva promoción», el estado inicial y la sección sin tocar son los de la maqueta", () => {
    expect(RUTA_DE_NUEVA_PROMOCION).toBe("/catalogo/promociones/nueva");
    expect(estadoInicial()).toEqual({ nombre: "", precio: "", secciones: {}, listas: [] });
    expect(seccionDe(estadoInicial(), "s-bebidas")).toEqual({
      entera: false,
      modo: "uno",
      cantidad: 1,
      platos: {},
    });
  });

  it("volver a «Elige uno» no toca las medidas que ya estaban (solo «Van todos» deja una)", () => {
    const base = con(
      estadoInicial(),
      marcar("s-cafes", "cafe"),
      (x) => alternarMedida(x, CARTA, "s-cafes", "cafe", "chico"),
      (x) => alternarMedida(x, CARTA, "s-cafes", "cafe", "mediano"),
    );
    expect(fijarModo(base, "s-cafes", "uno").secciones["s-cafes"]?.platos["cafe"]?.medidas).toEqual(
      ["chico", "mediano"],
    );
  });

  it("tocar una medida de un plato que no tiene medidas, o que no está en la carta, no cambia nada", () => {
    const marcado = con(
      estadoInicial(),
      marcar("s-platos", "milanesa"),
      marcar("s-platos", "fantasma"),
    );
    expect(alternarMedida(marcado, CARTA, "s-platos", "milanesa", "chico")).toEqual(marcado);
    expect(alternarMedida(marcado, CARTA, "s-platos", "fantasma", "chico")).toEqual(marcado);
  });

  it("con «Van todos» y un solo plato marcado las medidas se suman y se sacan una a una como siempre", () => {
    const e = con(
      estadoInicial(),
      marcar("s-cafes", "cafe"),
      marcar("s-cafes", "medialuna"),
      (x) => fijarModo(x, "s-cafes", "todos"),
      marcar("s-cafes", "medialuna"),
      (x) => alternarMedida(x, CARTA, "s-cafes", "cafe", "chico"),
      (x) => alternarMedida(x, CARTA, "s-cafes", "cafe", "mediano"),
    );
    expect(e.secciones["s-cafes"]?.platos["cafe"]?.medidas).toEqual(["chico", "mediano"]);
    // Sacar una deja la otra (no las vacía).
    expect(
      alternarMedida(e, CARTA, "s-cafes", "cafe", "chico").secciones["s-cafes"]?.platos["cafe"]
        ?.medidas,
    ).toEqual(["mediano"]);
  });

  it("una opción decidida en un plato de «Elige uno» viaja con ESE plato y no con los otros", () => {
    const e = con(
      estadoInicial(),
      marcar("s-platos", "pechuga"),
      marcar("s-platos", "milanesa"),
      (x) => fijarOpcion(x, "s-platos", "pechuga", "g-gu", "pure"),
    );
    expect(lugaresDeLaPromocion(e, CARTA)).toEqual([
      {
        tipo: "ELECCION_EN_SECCION",
        cantidad: 1,
        seccionDeCartaId: "s-platos",
        platos: [
          { productoId: "pechuga", varianteOpcionId: null, opcionIds: ["pure"], medidas: [] },
          { productoId: "milanesa", varianteOpcionId: null, opcionIds: [], medidas: [] },
        ],
      },
    ]);
  });

  it("«Van todos»: cada plato con su cantidad y su opción, en el pedido y en el resumen (un renglón con su plato)", () => {
    const e = con(
      estadoInicial(),
      marcar("s-platos", "pechuga"),
      marcar("s-platos", "milanesa"),
      (x) => fijarModo(x, "s-platos", "todos"),
      (x) => fijarOpcion(x, "s-platos", "pechuga", "g-gu", "fritas"),
      (x) => cambiarCantidadDelPlato(x, "s-platos", "milanesa", 2),
    );
    expect(lugaresDeLaPromocion(e, CARTA)).toEqual([
      {
        tipo: "ELECCION_EN_SECCION",
        cantidad: 1,
        seccionDeCartaId: "s-platos",
        platos: [
          { productoId: "pechuga", varianteOpcionId: null, opcionIds: ["fritas"], medidas: [] },
        ],
      },
      { tipo: "FIJO", cantidad: 3, productoId: "milanesa", varianteOpcionId: null },
    ]);
    expect(resumenDeLaPromocion(e, CARTA)).toEqual([
      {
        cantidad: 1,
        titulo: "pechuga",
        marca: null,
        partes: [
          { nombre: "pechuga", medidas: [], opciones: ["Papas fritas"], faltaLaMedida: false },
        ],
      },
      {
        cantidad: 3,
        titulo: "milanesa",
        marca: null,
        partes: [{ nombre: "milanesa", medidas: [], opciones: [], faltaLaMedida: false }],
      },
    ]);
  });

  it("un plato solo con varias opciones decididas de grupos distintos las lleva todas, en el orden de los grupos", () => {
    const carta: CartaParaArmar = {
      ...CARTA,
      productos: [
        plato("bife", "s-platos", {
          grupos: [
            guarnicion,
            {
              id: "g-pu",
              clase: "INCLUIDA",
              nombre: "Punto",
              opciones: [{ id: "jugoso", nombre: "Jugoso" }],
            },
          ],
        }),
      ],
    };
    const e = con(
      estadoInicial(),
      (x) => alternarPlato(x, carta, "s-platos", "bife"),
      (x) => fijarOpcion(x, "s-platos", "bife", "g-pu", "jugoso"),
      (x) => fijarOpcion(x, "s-platos", "bife", "g-gu", "pure"),
    );
    const lugar = lugaresDeLaPromocion(e, carta)[0];
    expect(lugar).toMatchObject({ platos: [{ opcionIds: ["pure", "jugoso"] }] });
  });
});

describe("rechazoConNombres: la posición del rechazo pasa a nombre con el mismo pedido que se mandó (DEC-CAT-064)", () => {
  const CLAVES = { id: "i", precioId: "p", versionId: "v" };
  const GENERICO = {
    codigo: "CATALOGO_ACCION_NO_PERMITIDA",
    clave: "catalogo.error.accion_no_permitida",
    presentacion: "AVISO",
  } as ErrorPublico;
  const rechazo = (
    codigo: "CATALOGO_PROMOCION_PLATO_INVALIDO" | "CATALOGO_PROMOCION_LUGAR_INVALIDO",
    parametros?: Record<string, string>,
  ): ErrorPublico => ({
    codigo,
    clave:
      codigo === "CATALOGO_PROMOCION_PLATO_INVALIDO"
        ? "catalogo.promocion.error_plato"
        : "catalogo.promocion.error_lugar",
    presentacion: "AVISO",
    ...(parametros === undefined ? {} : { parametros }),
  });
  // Un plato suelto de «Platos» (lugar fijo) y dos de «Bebidas» (lista), en ese orden.
  const armado = () => {
    let e = estadoInicial();
    e = { ...e, nombre: "Menú", precio: "100" };
    e = alternarPlato(e, CARTA, "s-platos", "milanesa");
    e = alternarPlato(e, CARTA, "s-bebidas", "gaseosa");
    return pedidoDeLaPromocion(e, CARTA, CLAVES);
  };
  const nombres = (error: ErrorPublico, pedido = armado()) =>
    rechazoConNombres(error, pedido, CARTA, GENERICO);

  it("un error que no es de lugar ni de plato pasa tal cual", () => {
    const otro = errorDeSiempre();
    expect(nombres(otro)).toBe(otro);
    expect(nombres(GENERICO)).toBe(GENERICO);
  });

  it("un lugar fijo se llama como su plato; un lugar de sección, como la sección", () => {
    const pedido = armado();
    expect(pedido.componentes.map((c) => c.tipo)).toEqual(["FIJO", "FIJO"]);
    expect(nombres(rechazo("CATALOGO_PROMOCION_LUGAR_INVALIDO", { lugar: "1" }), pedido)).toEqual(
      rechazo("CATALOGO_PROMOCION_LUGAR_INVALIDO", { lugar: "milanesa" }),
    );
    let e = estadoInicial();
    e = alternarPlato(e, CARTA, "s-bebidas", "gaseosa");
    e = alternarPlato(e, CARTA, "s-bebidas", "agua");
    const conLista = pedidoDeLaPromocion({ ...e, nombre: "M", precio: "1" }, CARTA, CLAVES);
    const lista = conLista.componentes[0];
    expect(lista?.tipo === "ELECCION_EN_SECCION" ? lista.platos.length : 0).toBeGreaterThan(0);
    expect(
      nombres(rechazo("CATALOGO_PROMOCION_PLATO_INVALIDO", { lugar: "1", plato: "2" }), conLista),
    ).toEqual(rechazo("CATALOGO_PROMOCION_PLATO_INVALIDO", { lugar: "Bebidas", plato: "agua" }));
    expect(
      nombres(rechazo("CATALOGO_PROMOCION_PLATO_INVALIDO", { lugar: "1", plato: "1" }), conLista),
    ).toEqual(rechazo("CATALOGO_PROMOCION_PLATO_INVALIDO", { lugar: "Bebidas", plato: "gaseosa" }));
  });

  it("el rechazo de un lugar lleva solo el lugar, aunque traiga un plato", () => {
    const r = nombres(rechazo("CATALOGO_PROMOCION_LUGAR_INVALIDO", { lugar: "2", plato: "1" }));
    expect(r.parametros).toEqual({ lugar: "gaseosa" });
  });

  it.each([
    ["sin parámetros", undefined],
    ["lugar que no existe", { lugar: "3" }],
    ["lugar en cero", { lugar: "0" }],
    ["lugar con texto", { lugar: "uno" }],
    ["lugar con ceros a la izquierda", { lugar: "01" }],
    ["lugar con cuatro dígitos", { lugar: "1000" }],
    ["lugar con decimales", { lugar: "1.0" }],
  ])(
    "lugar inválido (%s): el genérico, nunca un marcador ni un nombre inventado",
    (_caso, parametros) => {
      expect(nombres(rechazo("CATALOGO_PROMOCION_LUGAR_INVALIDO", parametros))).toBe(GENERICO);
      expect(nombres(rechazo("CATALOGO_PROMOCION_PLATO_INVALIDO", parametros))).toBe(GENERICO);
    },
  );

  it.each([
    ["sin plato", { lugar: "1" }],
    ["plato que no existe", { lugar: "1", plato: "2" }],
    ["plato en cero", { lugar: "1", plato: "0" }],
    ["plato con texto", { lugar: "1", plato: "x" }],
  ])("plato inválido (%s): el genérico", (_caso, parametros) => {
    // El lugar 1 es un plato suelto (fijo): no tiene platos adentro, así que ningún plato existe.
    expect(nombres(rechazo("CATALOGO_PROMOCION_PLATO_INVALIDO", parametros))).toBe(GENERICO);
  });

  it("un plato o una sección que ya no está en la carta: el genérico", () => {
    const pedido = armado();
    const sinCarta: CartaParaArmar = { secciones: [], productos: [] };
    expect(
      rechazoConNombres(
        rechazo("CATALOGO_PROMOCION_LUGAR_INVALIDO", { lugar: "1" }),
        pedido,
        sinCarta,
        GENERICO,
      ),
    ).toBe(GENERICO);
    let e = estadoInicial();
    e = alternarPlato(e, CARTA, "s-bebidas", "gaseosa");
    e = alternarPlato(e, CARTA, "s-bebidas", "agua");
    const lista = pedidoDeLaPromocion({ ...e, nombre: "M", precio: "1" }, CARTA, CLAVES);
    expect(
      rechazoConNombres(
        rechazo("CATALOGO_PROMOCION_PLATO_INVALIDO", { lugar: "1", plato: "1" }),
        lista,
        { secciones: CARTA.secciones, productos: [] },
        GENERICO,
      ),
    ).toBe(GENERICO);
    expect(
      rechazoConNombres(
        rechazo("CATALOGO_PROMOCION_LUGAR_INVALIDO", { lugar: "1" }),
        lista,
        { secciones: [], productos: CARTA.productos },
        GENERICO,
      ),
    ).toBe(GENERICO);
  });
});

function errorDeSiempre(): ErrorPublico {
  return {
    codigo: "CATALOGO_NOMBRE_REPETIDO",
    clave: "catalogo.error.nombre_repetido",
    presentacion: "AVISO",
  };
}

describe("«Lugar a elegir» con platos de varias secciones (T10b, DEC-CAT-060 y 063)", () => {
  const vacio = () => ({ ...estadoInicial(), nombre: "Menú", precio: "100" });
  const conLista = (...ids: string[]) =>
    ids.reduce((x, id) => alternarPlatoDeLista(x, CARTA, 0, id), agregarLista(vacio()));

  it("agregar suma un lugar vacío con cantidad 1 al final; quitar saca el de esa posición y una que no existe no cambia nada", () => {
    const dos = agregarLista(agregarLista(vacio()));
    expect(dos.listas).toEqual([
      { cantidad: 1, platos: [] },
      { cantidad: 1, platos: [] },
    ]);
    const marcada = alternarPlatoDeLista(dos, CARTA, 1, "agua");
    expect(quitarLista(marcada, 0).listas).toEqual([{ cantidad: 1, platos: ["agua"] }]);
    expect(quitarLista(marcada, 5)).toBe(marcada);
    expect(quitarLista(marcada, -1)).toBe(marcada);
  });

  it("marcar y desmarcar platos de cualquier sección; un plato con medidas, o que no está en la carta, no entra", () => {
    const e = conLista("pechuga", "gaseosa");
    expect(e.listas[0]?.platos).toEqual(["pechuga", "gaseosa"]);
    expect(alternarPlatoDeLista(e, CARTA, 0, "pechuga").listas[0]?.platos).toEqual(["gaseosa"]);
    expect(alternarPlatoDeLista(e, CARTA, 0, "cafe")).toBe(e);
    expect(alternarPlatoDeLista(e, CARTA, 0, "no-existe")).toBe(e);
    expect(alternarPlatoDeLista(e, CARTA, 3, "agua")).toBe(e);
    expect(entraEnLaLista(CARTA.productos.find((p) => p.id === "cafe") as never)).toBe(false);
    expect(entraEnLaLista(CARTA.productos.find((p) => p.id === "agua") as never)).toBe(true);
  });

  it("no pasa del tope de platos: el que sobra no se suma, pero uno marcado sí se puede sacar", () => {
    const platos = Array.from({ length: MAXIMO_DE_PLATOS_DE_LA_LISTA }, (_, i) => `p${String(i)}`);
    const carta: CartaParaArmar = {
      secciones: [{ id: "s", nombre: "S" }],
      productos: [...platos, "extra"].map((id) => plato(id, "s")),
    };
    const lleno = platos.reduce(
      (x, id) => alternarPlatoDeLista(x, carta, 0, id),
      agregarLista(vacio()),
    );
    expect(lleno.listas[0]?.platos).toHaveLength(50);
    expect(alternarPlatoDeLista(lleno, carta, 0, "extra")).toEqual(lleno);
    expect(alternarPlatoDeLista(lleno, carta, 0, "p0").listas[0]?.platos).toHaveLength(49);
  });

  it("la cantidad va de 1 a 9", () => {
    let e = agregarLista(vacio());
    e = cambiarCantidadDeLista(e, 0, -1);
    expect(e.listas[0]?.cantidad).toBe(1);
    for (let i = 0; i < 12; i += 1) e = cambiarCantidadDeLista(e, 0, 1);
    expect(e.listas[0]?.cantidad).toBe(9);
    expect(cambiarCantidadDeLista(e, 4, 1)).toBe(e);
  });

  it("el pedido lleva el lugar al final, sin sección, con los platos en el orden de la carta y sin medidas ni opciones", () => {
    const e = {
      ...conLista("gaseosa", "pechuga"),
      secciones: alternarSeccionEntera(estadoInicial(), CARTA, "s-cafes").secciones,
    };
    const lugares = lugaresDeLaPromocion(e, CARTA);
    expect(lugares.map((l) => l.tipo)).toEqual(["ELECCION_EN_SECCION", "ELECCION_EN_LISTA"]);
    expect(lugares[1]).toEqual({
      tipo: "ELECCION_EN_LISTA",
      cantidad: 1,
      platos: [
        { productoId: "pechuga", varianteOpcionId: null, opcionIds: [], medidas: [] },
        { productoId: "gaseosa", varianteOpcionId: null, opcionIds: [], medidas: [] },
      ],
    });
  });

  it("una lista con menos de dos platos igual se manda (el servidor dice que no está completa) y sola alcanza para poder guardar", () => {
    expect(lugaresDeLaPromocion(agregarLista(vacio()), CARTA)).toEqual([
      { tipo: "ELECCION_EN_LISTA", cantidad: 1, platos: [] },
    ]);
    expect(sePuedeGuardar(conLista("agua"), CARTA)).toBe(true);
    expect(sePuedeGuardar(vacio(), CARTA)).toBe(false);
  });

  it("«Así queda» la nombra aparte, con sus platos, y un id que ya no está en la carta no entra", () => {
    const e = conLista("agua", "milanesa");
    const [r] = resumenDeLaPromocion(e, CARTA);
    expect(r).toMatchObject({ marca: "LUGAR_A_ELEGIR", titulo: "", cantidad: 1 });
    expect(r?.partes.map((p) => p.nombre)).toEqual(["milanesa", "agua"]);
    expect(r?.partes.every((p) => p.medidas.length === 0 && p.opciones.length === 0)).toBe(true);
    const huerfano = { ...e, listas: [{ cantidad: 1, platos: ["agua", "ya-no-esta"] }] };
    expect(resumenDeLaPromocion(huerfano, CARTA)[0]?.partes.map((p) => p.nombre)).toEqual(["agua"]);
    expect(lugaresDeLaPromocion(huerfano, CARTA)[0]).toMatchObject({
      platos: [{ productoId: "agua" }],
    });
  });

  describe("el rechazo en un «Lugar a elegir»", () => {
    const CLAVES = { id: "i", precioId: "p", versionId: "v" };
    const GENERICO = {
      codigo: "CATALOGO_ACCION_NO_PERMITIDA",
      clave: "catalogo.error.accion_no_permitida",
      presentacion: "AVISO",
    } as ErrorPublico;
    const rechazo = (
      codigo: "CATALOGO_PROMOCION_PLATO_INVALIDO" | "CATALOGO_PROMOCION_LUGAR_INVALIDO",
      parametros: Record<string, string>,
    ) => ({ codigo, clave: "x", presentacion: "AVISO", parametros }) as unknown as ErrorPublico;
    // Lugar 1: la sección «Cafés» entera; lugar 2: primer «Lugar a elegir»; lugar 3: el segundo.
    const pedido = () => {
      let e = alternarSeccionEntera(vacio(), CARTA, "s-cafes");
      e = agregarLista(agregarLista(e));
      e = alternarPlatoDeLista(e, CARTA, 0, "pechuga");
      e = alternarPlatoDeLista(e, CARTA, 0, "gaseosa");
      e = alternarPlatoDeLista(e, CARTA, 1, "agua");
      return pedidoDeLaPromocion(e, CARTA, CLAVES);
    };

    it("con más de un lugar «a elegir» cada uno lleva su número; con uno solo, el nombre solo", () => {
      const dos = rechazoConNombres(
        rechazo("CATALOGO_PROMOCION_PLATO_INVALIDO", { lugar: "3", plato: "1" }),
        pedido(),
        CARTA,
        GENERICO,
        "Lugar a elegir",
      );
      expect(dos.parametros).toEqual({ lugar: "Lugar a elegir 2", plato: "agua" });
      const primero = rechazoConNombres(
        rechazo("CATALOGO_PROMOCION_LUGAR_INVALIDO", { lugar: "2" }),
        pedido(),
        CARTA,
        GENERICO,
        "Lugar a elegir",
      );
      expect(primero.parametros).toEqual({ lugar: "Lugar a elegir 1" });
      const solo = pedidoDeLaPromocion(
        alternarPlatoDeLista(agregarLista(vacio()), CARTA, 0, "agua"),
        CARTA,
        CLAVES,
      );
      expect(
        rechazoConNombres(
          rechazo("CATALOGO_PROMOCION_LUGAR_INVALIDO", { lugar: "1" }),
          solo,
          CARTA,
          GENERICO,
          "Lugar a elegir",
        ).parametros,
      ).toEqual({ lugar: "Lugar a elegir" });
    });

    it("sin el nombre del lugar «a elegir», o con un plato que no existe en él, sale el genérico", () => {
      expect(
        rechazoConNombres(
          rechazo("CATALOGO_PROMOCION_LUGAR_INVALIDO", { lugar: "2" }),
          pedido(),
          CARTA,
          GENERICO,
        ),
      ).toBe(GENERICO);
      expect(
        rechazoConNombres(
          rechazo("CATALOGO_PROMOCION_PLATO_INVALIDO", { lugar: "2", plato: "3" }),
          pedido(),
          CARTA,
          GENERICO,
          "Lugar a elegir",
        ),
      ).toBe(GENERICO);
    });

    it("dónde marcar en rojo: el lugar «a elegir» (desde 0) y su plato; la sección y su plato; el plato fijo en su sección", () => {
      const p = pedido();
      expect(
        dondeFalla(
          rechazo("CATALOGO_PROMOCION_PLATO_INVALIDO", { lugar: "3", plato: "1" }),
          p,
          CARTA,
        ),
      ).toEqual({ seccionId: null, lista: 1, productoId: "agua" });
      expect(
        dondeFalla(
          rechazo("CATALOGO_PROMOCION_LUGAR_INVALIDO", { lugar: "2", plato: "1" }),
          p,
          CARTA,
        ),
      ).toEqual({ seccionId: null, lista: 0, productoId: null });
      expect(
        dondeFalla(rechazo("CATALOGO_PROMOCION_LUGAR_INVALIDO", { lugar: "1" }), p, CARTA),
      ).toEqual({ seccionId: "s-cafes", lista: null, productoId: null });
      const fijo = pedidoDeLaPromocion(
        alternarPlato(vacio(), CARTA, "s-platos", "milanesa"),
        CARTA,
        CLAVES,
      );
      expect(
        dondeFalla(rechazo("CATALOGO_PROMOCION_LUGAR_INVALIDO", { lugar: "1" }), fijo, CARTA),
      ).toEqual({ seccionId: "s-platos", lista: null, productoId: "milanesa" });
      const enSeccion = pedidoDeLaPromocion(
        alternarPlato(
          alternarPlato(vacio(), CARTA, "s-bebidas", "gaseosa"),
          CARTA,
          "s-bebidas",
          "agua",
        ),
        CARTA,
        CLAVES,
      );
      expect(
        dondeFalla(
          rechazo("CATALOGO_PROMOCION_PLATO_INVALIDO", { lugar: "1", plato: "2" }),
          enSeccion,
          CARTA,
        ),
      ).toEqual({ seccionId: "s-bebidas", lista: null, productoId: "agua" });
    });

    it("una posición que no existe, un error de otra clase o parámetros rotos no marcan nada", () => {
      const p = pedido();
      expect(
        dondeFalla(rechazo("CATALOGO_PROMOCION_LUGAR_INVALIDO", { lugar: "9" }), p, CARTA),
      ).toBeNull();
      expect(dondeFalla(GENERICO, p, CARTA)).toBeNull();
      expect(
        dondeFalla(rechazo("CATALOGO_PROMOCION_LUGAR_INVALIDO", { lugar: "0" }), p, CARTA),
      ).toBeNull();
    });
  });
});

describe("el pedido de «Editar» (PR-C2)", () => {
  const e = (nombre = "", precio = "") =>
    alternarPlato({ ...estadoInicial(), nombre, precio }, CARTA, "s-platos", "milanesa");

  const VISTO = {
    promocionId: "promo",
    versionEsperada: 4,
    nombreEsperado: "Menú viejo",
    precioIdEsperado: "precio-visto",
  };
  const CLAVES = { versionId: "version-nueva", precioId: "precio-nuevo" };

  it("lleva la promoción, las claves del intento, lo que se vio y los lugares, con nombre y precio listos para el servidor: nada más", () => {
    const pedido = pedidoDeEdicion(
      e("  Menú nuevo ", "1500,50"),
      CARTA,
      { ...VISTO, estado: e() } as typeof VISTO,
      CLAVES,
    );
    expect(pedido).toEqual({
      promocionId: "promo",
      versionId: "version-nueva",
      versionEsperada: 4,
      componentes: [{ tipo: "FIJO", cantidad: 1, productoId: "milanesa", varianteOpcionId: null }],
      datos: {
        nombre: "Menú nuevo",
        nombreEsperado: "Menú viejo",
        precio: "1500.50",
        precioId: "precio-nuevo",
        precioIdEsperado: "precio-visto",
      },
    });
    expect(Object.keys(pedido).sort()).toEqual([
      "componentes",
      "datos",
      "promocionId",
      "versionEsperada",
      "versionId",
    ]);
    expect(Object.keys(pedido.datos).sort()).toEqual([
      "nombre",
      "nombreEsperado",
      "precio",
      "precioId",
      "precioIdEsperado",
    ]);
  });

  it("una promoción sin fila de precio manda el precio esperado en nulo", () => {
    const pedido = pedidoDeEdicion(
      e("Menú", "100"),
      CARTA,
      { ...VISTO, precioIdEsperado: null },
      CLAVES,
    );
    expect(pedido.datos.precioIdEsperado).toBeNull();
  });

  it("al editar, guardar exige nombre y precio válidos, algo que llevar y ninguna medida sin tocar", () => {
    expect(sePuedeGuardar(e("Menú", "100"), CARTA)).toBe(true);
    expect(sePuedeGuardar(e("", "100"), CARTA)).toBe(false);
    expect(sePuedeGuardar(e("Menú", ""), CARTA)).toBe(false);
    expect(sePuedeGuardar(estadoInicial(), CARTA)).toBe(false);
    const sinMedida = alternarPlato(
      { ...estadoInicial(), nombre: "Menú", precio: "100" },
      CARTA,
      "s-cafes",
      "cafe",
    );
    expect(sePuedeGuardar(sinMedida, CARTA)).toBe(false);
  });
});

describe("rechazo: posiciones de 1 a 3 dígitos y casos de una sola condición", () => {
  const GENERICO = {
    codigo: "CATALOGO_ACCION_NO_PERMITIDA",
    clave: "catalogo.error.accion_no_permitida",
    presentacion: "AVISO",
  } as ErrorPublico;
  const rechazo = (codigo: string, parametros?: Record<string, string>): ErrorPublico =>
    ({
      codigo,
      clave: "x",
      presentacion: "AVISO",
      ...(parametros === undefined ? {} : { parametros }),
    }) as unknown as ErrorPublico;
  const fijos = (n: number) => ({
    componentes: Array.from({ length: n }, (_, i) => ({
      tipo: "FIJO" as const,
      cantidad: 1,
      productoId: i % 2 === 0 ? "milanesa" : "agua",
      varianteOpcionId: null,
    })),
  });

  it.each([
    ["1", 1],
    ["9", 9],
    ["10", 10],
    ["12", 12],
    ["99", 99],
    ["100", 100],
    ["120", 120],
    ["999", 999],
  ])("el lugar %s se busca en esa posición del pedido", (texto, n) => {
    const pedido = fijos(n);
    const r = rechazoConNombres(
      rechazo("CATALOGO_PROMOCION_LUGAR_INVALIDO", { lugar: texto }),
      pedido,
      CARTA,
      GENERICO,
    );
    expect(r.parametros).toEqual({ lugar: n % 2 === 1 ? "milanesa" : "agua" });
  });

  it.each(["0", "00", "01", "1000", "-1", "1.5", "1a", "a1", " 1", "1 ", "1\n", "١", ""])(
    "el lugar «%s» no es una posición: el genérico",
    (texto) => {
      expect(
        rechazoConNombres(
          rechazo("CATALOGO_PROMOCION_LUGAR_INVALIDO", { lugar: texto }),
          fijos(999),
          CARTA,
          GENERICO,
        ),
      ).toBe(GENERICO);
    },
  );

  it("un plato de 2 y 3 dígitos se busca en su posición dentro del lugar", () => {
    const lista = (n: number) => ({
      componentes: [
        {
          tipo: "ELECCION_EN_LISTA" as const,
          cantidad: 1,
          platos: Array.from({ length: n }, (_, i) => ({
            productoId: i === n - 1 ? "agua" : "gaseosa",
            varianteOpcionId: null,
            opcionIds: [],
            medidas: [],
          })),
        },
      ],
    });
    for (const n of [10, 12, 100]) {
      const r = rechazoConNombres(
        rechazo("CATALOGO_PROMOCION_PLATO_INVALIDO", { lugar: "1", plato: String(n) }),
        lista(n),
        CARTA,
        GENERICO,
        "Lugar a elegir",
      );
      expect(r.parametros).toEqual({ lugar: "Lugar a elegir", plato: "agua" });
    }
  });

  it("un error de otra clase, aunque traiga un lugar válido, no marca ni nombra nada", () => {
    const otro = rechazo("CATALOGO_NOMBRE_REPETIDO", { lugar: "1" });
    expect(dondeFalla(otro, fijos(2), CARTA)).toBeNull();
    expect(rechazoConNombres(otro, fijos(2), CARTA, GENERICO)).toBe(otro);
  });

  it("un «Lugar a elegir» solo, entre otros lugares, no lleva número", () => {
    const pedido = {
      componentes: [
        { tipo: "FIJO" as const, cantidad: 1, productoId: "milanesa", varianteOpcionId: null },
        { tipo: "ELECCION_EN_LISTA" as const, cantidad: 1, platos: [] },
      ],
    };
    const r = rechazoConNombres(
      rechazo("CATALOGO_PROMOCION_LUGAR_INVALIDO", { lugar: "2" }),
      pedido,
      CARTA,
      GENERICO,
      "Lugar a elegir",
    );
    expect(r.parametros).toEqual({ lugar: "Lugar a elegir" });
  });

  it("dónde marcar: un plato que no existe en el lugar no marca plato; un plato fijo está en SU sección (no en la del primero de la carta) y uno que ya no está en la carta no marca sección", () => {
    const enSeccion = pedidoDeLaPromocion(
      con(
        { ...estadoInicial(), nombre: "M", precio: "1" },
        (x) => alternarPlato(x, CARTA, "s-bebidas", "gaseosa"),
        (x) => alternarPlato(x, CARTA, "s-bebidas", "agua"),
      ),
      CARTA,
      { id: "i", precioId: "p", versionId: "v" },
    );
    expect(
      dondeFalla(
        rechazo("CATALOGO_PROMOCION_PLATO_INVALIDO", { lugar: "1", plato: "9" }),
        enSeccion,
        CARTA,
      ),
    ).toEqual({ seccionId: "s-bebidas", lista: null, productoId: null });
    const lista = {
      componentes: [
        {
          tipo: "ELECCION_EN_LISTA" as const,
          cantidad: 1,
          platos: [{ productoId: "agua", varianteOpcionId: null, opcionIds: [], medidas: [] }],
        },
      ],
    };
    expect(
      dondeFalla(
        rechazo("CATALOGO_PROMOCION_PLATO_INVALIDO", { lugar: "1", plato: "5" }),
        lista,
        CARTA,
      ),
    ).toEqual({ seccionId: null, lista: 0, productoId: null });
    const fijoEnOtraSeccion = {
      componentes: [
        { tipo: "FIJO" as const, cantidad: 1, productoId: "agua", varianteOpcionId: null },
      ],
    };
    expect(
      dondeFalla(
        rechazo("CATALOGO_PROMOCION_LUGAR_INVALIDO", { lugar: "1" }),
        fijoEnOtraSeccion,
        CARTA,
      ),
    ).toEqual({ seccionId: "s-bebidas", lista: null, productoId: "agua" });
    const fijoPerdido = {
      componentes: [
        { tipo: "FIJO" as const, cantidad: 1, productoId: "ya-no-esta", varianteOpcionId: null },
      ],
    };
    expect(
      dondeFalla(rechazo("CATALOGO_PROMOCION_LUGAR_INVALIDO", { lugar: "1" }), fijoPerdido, CARTA),
    ).toEqual({ seccionId: null, lista: null, productoId: "ya-no-esta" });
  });

  it("«Así queda»: las partes de un «Lugar a elegir» no piden medida", () => {
    const e = alternarPlatoDeLista(
      alternarPlatoDeLista(
        agregarLista({ ...estadoInicial(), nombre: "M", precio: "1" }),
        CARTA,
        0,
        "agua",
      ),
      CARTA,
      0,
      "gaseosa",
    );
    const partes = resumenDeLaPromocion(e, CARTA)[0]?.partes ?? [];
    expect(partes).toHaveLength(2);
    expect(partes.map((p) => p.faltaLaMedida)).toEqual([false, false]);
  });
});
