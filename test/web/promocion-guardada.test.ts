import { describe, expect, it } from "vitest";
import { lugaresDeLaPromocion } from "../../apps/web/ui/plantillas/promociones/armado-de-la-promocion";
import {
  estadoDeLaPromocionGuardada,
  precioParaMostrar,
  type LugarGuardado,
  type PromocionGuardada,
} from "../../apps/web/ui/plantillas/promociones/modelo-de-promocion-guardada";
import {
  agregarLista,
  alternarMedida,
  alternarPlato,
  alternarPlatoDeLista,
  alternarSeccionEntera,
  cambiarCantidadDeLaSeccion,
  cambiarCantidadDelPlato,
  estadoInicial,
  fijarModo,
  fijarOpcion,
  type CartaParaArmar,
  type EstadoDeLaPromocion,
  type ProductoParaArmar,
} from "../../apps/web/ui/plantillas/promociones/modelo-de-promocion";

/**
 * La promoción guardada vuelve a la pantalla de «Editar» (PR-C2): todo lo que la pantalla sabe armar se reconstruye y, dado vuelta, da EXACTAMENTE lo guardado; lo que no se puede representar sin
 * perder algo devuelve `null` (no se abre; sale el genérico). Previene: editar una promoción y perder contenido en silencio al guardar.
 */
const plato = (
  id: string,
  seccionId: string | null,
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
const guarnicion = {
  id: "g-gu",
  clase: "INCLUIDA" as const,
  nombre: "Guarnición",
  opciones: [
    { id: "fritas", nombre: "Papas fritas" },
    { id: "pure", nombre: "Puré" },
  ],
};
const salsa = {
  ...guarnicion,
  id: "g-sa",
  nombre: "Salsa",
  opciones: [{ id: "ajo", nombre: "Ajo" }],
};
const adicional = { ...guarnicion, id: "g-ad", clase: "ADICIONAL" as const };
const medidas = (...ids: string[]) => ({
  opciones: ids.map((id) => ({ id, nombre: id.toUpperCase(), precio: "100" })),
});
const CARTA: CartaParaArmar = {
  secciones: [
    { id: "s-platos", nombre: "Platos" },
    { id: "s-bebidas", nombre: "Bebidas" },
    { id: "s-cafes", nombre: "Cafés" },
  ],
  productos: [
    plato("pechuga", "s-platos", { grupos: [guarnicion, salsa, adicional] }),
    plato("milanesa", "s-platos"),
    plato("gaseosa", "s-bebidas"),
    plato("agua", "s-bebidas"),
    plato("jugo", "s-bebidas"),
    plato("cafe", "s-cafes", {
      variante: medidas("chico", "mediano", "grande"),
      precio: { tipo: "SEGUN_MEDIDA" },
    }),
    plato("medialuna", "s-cafes"),
    plato("suelto", null),
  ],
};

const con = (
  e: EstadoDeLaPromocion,
  ...pasos: ((x: EstadoDeLaPromocion) => EstadoDeLaPromocion)[]
) => pasos.reduce((x, paso) => paso(x), e);
const marcar = (s: string, p: string) => (x: EstadoDeLaPromocion) => alternarPlato(x, CARTA, s, p);
const base = (...pasos: ((x: EstadoDeLaPromocion) => EstadoDeLaPromocion)[]) =>
  con({ ...estadoInicial(), nombre: "Menú", precio: "11000" }, ...pasos);

const guardada = (lugares: readonly LugarGuardado[]): PromocionGuardada => ({
  id: "promo",
  nombre: "Menú",
  precio: "11000.000000",
  versionId: "v",
  version: 3,
  lugares,
});
/** Lo que saldría guardado de ese estado (el servidor devuelve la misma forma). */
const guardadaDe = (e: EstadoDeLaPromocion) => guardada(lugaresDeLaPromocion(e, CARTA));
const dichosPor = (e: EstadoDeLaPromocion) =>
  JSON.stringify(
    lugaresDeLaPromocion(e, CARTA)
      .map((l) => JSON.stringify(l))
      .sort(),
  );

describe("el contenido guardado vuelve a la pantalla tal cual", () => {
  const casos: readonly [string, EstadoDeLaPromocion][] = [
    [
      "una sección entera con su cantidad",
      base(
        (e) => alternarSeccionEntera(e, CARTA, "s-bebidas"),
        (e) => cambiarCantidadDeLaSeccion(e, "s-bebidas", 1),
      ),
    ],
    ["un plato fijo", base(marcar("s-platos", "milanesa"))],
    [
      "un plato fijo con su cantidad",
      base(marcar("s-platos", "milanesa"), (e) => cambiarCantidadDeLaSeccion(e, "s-platos", 2)),
    ],
    [
      "un plato fijo con una sola medida",
      base(marcar("s-cafes", "cafe"), (e) =>
        alternarMedida(e, CARTA, "s-cafes", "cafe", "mediano"),
      ),
    ],
    [
      "un plato con opciones decididas (lista de un plato)",
      base(
        marcar("s-platos", "pechuga"),
        (e) => fijarOpcion(e, "s-platos", "pechuga", "g-gu", "fritas"),
        (e) => fijarOpcion(e, "s-platos", "pechuga", "g-sa", "ajo"),
      ),
    ],
    [
      "un plato con dos medidas a elegir",
      base(
        marcar("s-cafes", "cafe"),
        (e) => alternarMedida(e, CARTA, "s-cafes", "cafe", "chico"),
        (e) => alternarMedida(e, CARTA, "s-cafes", "cafe", "grande"),
      ),
    ],
    [
      "«Elige uno» con varios platos y cantidad",
      base(marcar("s-bebidas", "gaseosa"), marcar("s-bebidas", "agua"), (e) =>
        cambiarCantidadDeLaSeccion(e, "s-bebidas", 2),
      ),
    ],
    [
      "«Elige uno» con un plato con medidas y otro con opciones",
      base(
        marcar("s-cafes", "cafe"),
        (e) => alternarMedida(e, CARTA, "s-cafes", "cafe", "chico"),
        (e) => alternarMedida(e, CARTA, "s-cafes", "cafe", "mediano"),
        marcar("s-cafes", "medialuna"),
      ),
    ],
    [
      "«Van todos» con cantidades distintas",
      base(
        marcar("s-bebidas", "gaseosa"),
        marcar("s-bebidas", "agua"),
        (e) => fijarModo(e, "s-bebidas", "todos"),
        (e) => cambiarCantidadDelPlato(e, "s-bebidas", "agua", 2),
      ),
    ],
    [
      "«Van todos» con un plato con opciones decididas",
      base(
        marcar("s-platos", "pechuga"),
        marcar("s-platos", "milanesa"),
        (e) => fijarModo(e, "s-platos", "todos"),
        (e) => fijarOpcion(e, "s-platos", "pechuga", "g-gu", "pure"),
      ),
    ],
    [
      "un «Lugar a elegir» de varias secciones",
      base(
        agregarLista,
        (e) => alternarPlatoDeLista(e, CARTA, 0, "pechuga"),
        (e) => alternarPlatoDeLista(e, CARTA, 0, "gaseosa"),
      ),
    ],
    [
      "dos «Lugar a elegir» con secciones y platos sueltos",
      base(
        marcar("s-platos", "milanesa"),
        (e) => alternarSeccionEntera(e, CARTA, "s-cafes"),
        agregarLista,
        agregarLista,
        (e) => alternarPlatoDeLista(e, CARTA, 0, "agua"),
        (e) => alternarPlatoDeLista(e, CARTA, 0, "jugo"),
        (e) => alternarPlatoDeLista(e, CARTA, 1, "medialuna"),
        (e) => alternarPlatoDeLista(e, CARTA, 1, "milanesa"),
      ),
    ],
  ];

  it.each(casos)("%s", (_nombre, e) => {
    const guardado = guardadaDe(e);
    const vuelta = estadoDeLaPromocionGuardada(guardado, CARTA);
    expect(vuelta).not.toBeNull();
    expect(dichosPor(vuelta as EstadoDeLaPromocion)).toBe(dichosPor(e));
    expect(vuelta?.nombre).toBe("Menú");
    expect(vuelta?.precio).toBe("11000.00");
  });

  it("el orden de los lugares y de los platos guardados no importa: la pantalla los pone en el de la carta", () => {
    const e = base(
      marcar("s-platos", "milanesa"),
      marcar("s-bebidas", "gaseosa"),
      marcar("s-bebidas", "agua"),
    );
    const g = guardadaDe(e);
    const desordenada = guardada(
      [...g.lugares]
        .reverse()
        .map((l) =>
          l.tipo === "ELECCION_EN_SECCION" ? { ...l, platos: [...l.platos].reverse() } : l,
        ),
    );
    const vuelta = estadoDeLaPromocionGuardada(desordenada, CARTA);
    expect(vuelta).not.toBeNull();
    expect(dichosPor(vuelta as EstadoDeLaPromocion)).toBe(dichosPor(e));
  });
});

describe("lo que la pantalla no sabe representar no se abre (null): nunca se pierde contenido en silencio", () => {
  const fijo = (productoId: string, cantidad = 1): LugarGuardado => ({
    tipo: "FIJO",
    cantidad,
    productoId,
    varianteOpcionId: null,
  });
  const lista = (seccionDeCartaId: string, platos: string[], cantidad = 1): LugarGuardado => ({
    tipo: "ELECCION_EN_SECCION",
    cantidad,
    seccionDeCartaId,
    platos: platos.map((productoId) => ({
      productoId,
      varianteOpcionId: null,
      medidas: [],
      opcionIds: [],
    })),
  });

  it.each([
    [
      "dos lugares «Elige uno» de la misma sección",
      [lista("s-bebidas", ["gaseosa", "agua"]), lista("s-bebidas", ["agua", "jugo"])],
    ],
    ["un plato fijo sin sección", [fijo("suelto")]],
    ["un plato que ya no está en la carta de la sucursal", [fijo("viejo")]],
    ["una sección que ya no está en la carta", [lista("s-borrada", [])]],
    [
      "un plato de una lista que ya no está en la carta",
      [lista("s-bebidas", ["gaseosa", "viejo"])],
    ],
    [
      "una lista de un solo plato sin opciones ni medidas (la pantalla lo guardaría como plato fijo)",
      [lista("s-bebidas", ["gaseosa"])],
    ],
    ["el mismo plato dos veces como fijo", [fijo("milanesa"), fijo("milanesa")]],
    [
      "un fijo y una «Toda la sección» de la misma sección",
      [fijo("gaseosa"), lista("s-bebidas", [])],
    ],
    [
      "un fijo y una lista de varios platos de la misma sección",
      [fijo("gaseosa"), lista("s-bebidas", ["agua", "jugo"])],
    ],
    [
      "una opción que no es de un grupo de incluidas",
      [
        {
          tipo: "ELECCION_EN_SECCION",
          cantidad: 1,
          seccionDeCartaId: "s-platos",
          platos: [
            {
              productoId: "pechuga",
              varianteOpcionId: null,
              medidas: [],
              opcionIds: ["fritas", "pure"],
            },
          ],
        },
      ],
    ],
    [
      "dos opciones del mismo grupo",
      [
        {
          tipo: "ELECCION_EN_SECCION",
          cantidad: 1,
          seccionDeCartaId: "s-platos",
          platos: [
            {
              productoId: "pechuga",
              varianteOpcionId: null,
              medidas: [],
              opcionIds: ["fritas", "pure"],
            },
          ],
        },
      ],
    ],
    [
      "una opción que no existe",
      [
        {
          tipo: "ELECCION_EN_SECCION",
          cantidad: 1,
          seccionDeCartaId: "s-platos",
          platos: [
            {
              productoId: "pechuga",
              varianteOpcionId: null,
              medidas: [],
              opcionIds: ["inventada"],
            },
          ],
        },
      ],
    ],
    [
      "un lugar «a elegir» con un plato con medidas",
      [
        {
          tipo: "ELECCION_EN_LISTA",
          cantidad: 1,
          platos: [
            {
              productoId: "cafe",
              varianteOpcionId: null,
              medidas: ["chico", "mediano"],
              opcionIds: [],
            },
            { productoId: "agua", varianteOpcionId: null, medidas: [], opcionIds: [] },
          ],
        },
      ],
    ],
    [
      "un lugar «a elegir» con un plato repetido",
      [
        {
          tipo: "ELECCION_EN_LISTA",
          cantidad: 1,
          platos: [
            { productoId: "agua", varianteOpcionId: null, medidas: [], opcionIds: [] },
            { productoId: "agua", varianteOpcionId: null, medidas: [], opcionIds: [] },
          ],
        },
      ],
    ],
    [
      "un lugar «a elegir» con una opción decidida",
      [
        {
          tipo: "ELECCION_EN_LISTA",
          cantidad: 1,
          platos: [
            { productoId: "pechuga", varianteOpcionId: null, medidas: [], opcionIds: ["fritas"] },
            { productoId: "agua", varianteOpcionId: null, medidas: [], opcionIds: [] },
          ],
        },
      ],
    ],
  ] as const)("%s", (_nombre, lugares) => {
    expect(
      estadoDeLaPromocionGuardada(guardada(lugares as readonly LugarGuardado[]), CARTA),
    ).toBeNull();
  });

  it("sin lugares tampoco hay nada que editar sin perder: el estado vacío reproduce cero lugares y la pantalla no deja guardarlo", () => {
    const vuelta = estadoDeLaPromocionGuardada(guardada([]), CARTA);
    expect(vuelta === null || lugaresDeLaPromocion(vuelta, CARTA).length === 0).toBe(true);
  });
});

describe("el precio guardado como se muestra", () => {
  it.each([
    ["11000.000000", "11000.00"],
    ["11000", "11000.00"],
    ["11000.5", "11000.50"],
    ["0.050000", "0.05"],
    ["1234.567000", "1234.567"],
    ["", ""],
  ])("%s → %s", (guardado, mostrado) => {
    expect(precioParaMostrar(guardado)).toBe(mostrado === "" && guardado === "" ? "" : mostrado);
  });

  it("sin precio vigente, queda vacío; algo que no es un importe queda tal cual (nunca se inventa uno)", () => {
    expect(precioParaMostrar(null)).toBe("");
    expect(precioParaMostrar("mucho")).toBe("mucho");
    expect(precioParaMostrar("-5.00")).toBe("-5.00");
  });
});
