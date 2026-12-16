import { describe, expect, it } from "vitest";
import type { ErrorPublico } from "../../src/capacidades/experiencia/respuesta";
import {
  lugaresDeLaPromocion,
  pedidoDeLaPromocion,
  precioParaEnviar,
  rechazoConNombres,
  resumenDeLaPromocion,
  sePuedeGuardar,
} from "../../apps/web/ui/plantillas/promociones/armado-de-la-promocion";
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
    expect(estadoInicial()).toEqual({ nombre: "", precio: "", secciones: {} });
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
