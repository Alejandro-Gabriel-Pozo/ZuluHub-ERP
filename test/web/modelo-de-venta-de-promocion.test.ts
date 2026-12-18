import { describe, expect, it } from "vitest";
import {
  claveDeLaUnidad,
  elegirMedida,
  elegirOpciones,
  elegirPlato,
  platoElegido,
  SIN_ELEGIR,
  promocionesVisibles,
  promocionElegida,
  sePuedeAgregarLaPromocion,
  type EstadoDeLaHoja,
  type LugarDeLaPromocion,
  type PlatoDeLaPromocion,
  type PromocionParaLaVenta,
} from "../../apps/web/ui/plantillas/venta/modelo-de-venta-de-promocion";

/**
 * El modelo puro de la hoja de una promoción (E8-T10, PR-E1b), el mismo para el salón y el mostrador: cuándo se puede agregar, qué se manda al servidor y que nunca viaja un precio ni una
 * cantidad. Previene: agregar una promoción con un lugar sin elegir, mandar la medida de otro plato, perder una opción obligatoria o mandar un plato en un lugar fijo.
 */
const plato = (id: string, extra: Partial<PlatoDeLaPromocion> = {}): PlatoDeLaPromocion => ({
  productoId: id,
  nombre: `Plato ${id}`,
  medidas: [],
  grupos: [],
  ...extra,
});
const SABOR = {
  id: "g-sabor",
  nombre: "Sabor",
  obligatorio: true,
  admiteVarias: false,
  opciones: [
    { id: "o-naranja", nombre: "Naranja" },
    { id: "o-pomelo", nombre: "Pomelo" },
  ],
};
const FIJO: LugarDeLaPromocion = { cantidad: 1, fijo: true, elegibles: [plato("hamburguesa")] };
const BEBIDA: LugarDeLaPromocion = {
  cantidad: 2,
  fijo: false,
  elegibles: [
    plato("cafe", {
      medidas: [
        { id: "m-chico", nombre: "Chico" },
        { id: "m-grande", nombre: "Grande" },
      ],
    }),
    plato("jugo", { grupos: [SABOR] }),
    plato("soda"),
  ],
};
const PROMO: PromocionParaLaVenta = {
  id: "promo",
  nombre: "Menú",
  precio: "5000.000000",
  lugares: [FIJO, BEBIDA],
};
const k = claveDeLaUnidad;

describe("lo que se ve antes de elegir", () => {
  it("una unidad sin elegir no tiene plato, ni medida, ni opciones: exactamente esas tres claves", () => {
    expect(SIN_ELEGIR).toEqual({ productoId: null, medidaId: null, opciones: {} });
    expect(Object.keys(SIN_ELEGIR).sort()).toEqual(["medidaId", "opciones", "productoId"]);
  });

  it("elegir la medida de una unidad que no se tocó parte de ese valor inicial", () => {
    expect(elegirMedida({}, k(2, 1), "m-chico")[k(2, 1)]).toEqual({
      productoId: null,
      medidaId: "m-chico",
      opciones: {},
    });
    expect(elegirOpciones({}, k(2, 1), "g-sabor", ["o-naranja"])[k(2, 1)]).toEqual({
      productoId: null,
      medidaId: null,
      opciones: { "g-sabor": ["o-naranja"] },
    });
  });

  it("un grupo optativo que no se tocó no manda ninguna opción (ni inventa una)", () => {
    const opcional = plato("jugo", { grupos: [{ ...SABOR, obligatorio: false }] });
    const promo = { ...PROMO, lugares: [{ ...BEBIDA, cantidad: 1, elegibles: [opcional] }] };
    const r = promocionElegida(promo, elegirPlato({}, k(1, 1), "jugo"));
    expect(r?.elecciones[0]?.opcionIds).toEqual([]);
  });
});

describe("la clave de la unidad", () => {
  it("junta la posición y la unidad, desde 1", () => {
    expect(k(1, 1)).toBe("1:1");
    expect(k(2, 3)).toBe("2:3");
  });
});

describe("sePuedeAgregarLaPromocion", () => {
  it("un lugar fijo no pide nada: una promoción solo de fijos se puede agregar de entrada", () => {
    expect(sePuedeAgregarLaPromocion({ ...PROMO, lugares: [FIJO] }, {})).toBe(true);
  });

  it("sin lugares no hay qué vender", () => {
    expect(sePuedeAgregarLaPromocion({ ...PROMO, lugares: [] }, {})).toBe(false);
  });

  it("con un lugar a elegir sin elegir, no", () => {
    expect(sePuedeAgregarLaPromocion(PROMO, {})).toBe(false);
    expect(sePuedeAgregarLaPromocion(PROMO, elegirPlato({}, k(2, 1), "soda"))).toBe(false);
  });

  it("cada unidad de un lugar con cantidad 2 se elige por separado", () => {
    const una = elegirPlato({}, k(2, 1), "soda");
    const dos = elegirPlato(una, k(2, 2), "soda");
    expect(sePuedeAgregarLaPromocion(PROMO, una)).toBe(false);
    expect(sePuedeAgregarLaPromocion(PROMO, dos)).toBe(true);
  });

  it("un plato con medidas pide la medida; un grupo obligatorio pide una opción; uno que no, no", () => {
    let e: EstadoDeLaHoja = elegirPlato(elegirPlato({}, k(2, 1), "cafe"), k(2, 2), "jugo");
    expect(sePuedeAgregarLaPromocion(PROMO, e)).toBe(false);
    e = elegirMedida(e, k(2, 1), "m-chico");
    expect(sePuedeAgregarLaPromocion(PROMO, e)).toBe(false);
    e = elegirOpciones(e, k(2, 2), "g-sabor", ["o-naranja"]);
    expect(sePuedeAgregarLaPromocion(PROMO, e)).toBe(true);
  });

  it("una medida que no es del plato elegido no vale", () => {
    const e = elegirMedida(
      elegirPlato(elegirPlato({}, k(2, 1), "cafe"), k(2, 2), "soda"),
      k(2, 1),
      "m-otra",
    );
    expect(sePuedeAgregarLaPromocion(PROMO, e)).toBe(false);
  });

  it("un grupo obligatorio con la lista vacía no está decidido", () => {
    const e = elegirOpciones(
      elegirPlato(elegirPlato({}, k(2, 1), "jugo"), k(2, 2), "soda"),
      k(2, 1),
      "g-sabor",
      [],
    );
    expect(sePuedeAgregarLaPromocion(PROMO, e)).toBe(false);
  });

  it("un grupo optativo puede quedar sin elegir", () => {
    const opcional = plato("jugo", { grupos: [{ ...SABOR, obligatorio: false }] });
    const promo = { ...PROMO, lugares: [{ ...BEBIDA, cantidad: 1, elegibles: [opcional] }] };
    expect(sePuedeAgregarLaPromocion(promo, elegirPlato({}, k(1, 1), "jugo"))).toBe(true);
  });
});

describe("cambiar de plato", () => {
  it("la medida y las opciones del anterior no pasan al nuevo", () => {
    let e = elegirPlato({}, k(2, 1), "cafe");
    e = elegirMedida(e, k(2, 1), "m-grande");
    e = elegirOpciones(e, k(2, 1), "g-sabor", ["o-naranja"]);
    expect(elegirPlato(e, k(2, 1), "soda")[k(2, 1)]).toEqual({
      productoId: "soda",
      medidaId: null,
      opciones: {},
    });
  });

  it("no toca la elección de otra unidad", () => {
    const e = elegirPlato(elegirPlato({}, k(2, 1), "cafe"), k(2, 2), "soda");
    expect(elegirPlato(e, k(2, 1), "jugo")[k(2, 2)]?.productoId).toBe("soda");
  });
});

describe("platoElegido", () => {
  it("en un lugar fijo es el único; en uno a elegir, el elegido, y sin elegir no hay", () => {
    expect(platoElegido(FIJO, { productoId: null, medidaId: null, opciones: {} })?.productoId).toBe(
      "hamburguesa",
    );
    expect(platoElegido(BEBIDA, { productoId: "soda", medidaId: null, opciones: {} })?.nombre).toBe(
      "Plato soda",
    );
    expect(platoElegido(BEBIDA, { productoId: null, medidaId: null, opciones: {} })).toBeNull();
    expect(platoElegido(BEBIDA, { productoId: "otro", medidaId: null, opciones: {} })).toBeNull();
  });
});

describe("promocionElegida: lo que se manda al servidor", () => {
  it("mientras falte algo no hay nada que mandar", () => {
    expect(promocionElegida(PROMO, {})).toBeNull();
  });

  it("manda una elección por unidad: sin plato en el fijo, la medida solo si el plato la ofrece, las opciones del plato; sin precio ni cantidad", () => {
    let e: EstadoDeLaHoja = elegirPlato(elegirPlato({}, k(2, 1), "cafe"), k(2, 2), "jugo");
    e = elegirMedida(e, k(2, 1), "m-grande");
    e = elegirOpciones(e, k(2, 2), "g-sabor", ["o-pomelo"]);
    const r = promocionElegida(PROMO, e);
    expect(r).toEqual({
      promocionId: "promo",
      elecciones: [
        { posicion: 1, unidad: 1, opcionIds: [] },
        { posicion: 2, unidad: 1, productoId: "cafe", varianteOpcionId: "m-grande", opcionIds: [] },
        { posicion: 2, unidad: 2, productoId: "jugo", opcionIds: ["o-pomelo"] },
      ],
    });
    expect(Object.keys(r ?? {}).sort()).toEqual(["elecciones", "promocionId"]);
  });

  it("un plato sin medidas no manda medida aunque el estado tenga una; las opciones de otro grupo no se mandan", () => {
    let e: EstadoDeLaHoja = elegirPlato(elegirPlato({}, k(2, 1), "soda"), k(2, 2), "soda");
    e = elegirMedida(e, k(2, 1), "m-chico");
    e = elegirOpciones(e, k(2, 1), "g-sabor", ["o-naranja"]);
    const r = promocionElegida(PROMO, e);
    expect(r?.elecciones[1]).toEqual({ posicion: 2, unidad: 1, productoId: "soda", opcionIds: [] });
  });

  it("las opciones salen en el orden de los grupos del plato", () => {
    const g2 = { ...SABOR, id: "g-hielo", nombre: "Hielo", obligatorio: false };
    const promo = {
      ...PROMO,
      lugares: [{ cantidad: 1, fijo: false, elegibles: [plato("jugo", { grupos: [SABOR, g2] })] }],
    };
    let e = elegirPlato({}, k(1, 1), "jugo");
    e = elegirOpciones(e, k(1, 1), "g-hielo", ["o-pomelo"]);
    e = elegirOpciones(e, k(1, 1), "g-sabor", ["o-naranja"]);
    expect(promocionElegida(promo, e)?.elecciones[0]?.opcionIds).toEqual(["o-naranja", "o-pomelo"]);
  });
});

describe("promocionesVisibles", () => {
  const otra: PromocionParaLaVenta = { ...PROMO, id: "otra", nombre: "Desayuno Ejecutivo" };
  const todas = [PROMO, otra];

  it("sin búsqueda salen todas, cada una una vez y en el mismo orden", () => {
    expect(promocionesVisibles(todas, "")).toEqual(todas);
    expect(promocionesVisibles(todas, "   ")).toEqual(todas);
  });

  it("con búsqueda sale solo la que tiene todas las palabras, sin importar mayúsculas ni tildes", () => {
    expect(promocionesVisibles(todas, "menu").map((p) => p.id)).toEqual(["promo"]);
    expect(promocionesVisibles(todas, "EJECUTIVO desayuno").map((p) => p.id)).toEqual(["otra"]);
    expect(promocionesVisibles(todas, "menu desayuno")).toEqual([]);
  });

  it("busca por palabras y no por letras sueltas", () => {
    const larga: PromocionParaLaVenta = { ...PROMO, id: "larga", nombre: "Menu Ejecutivo" };
    // «em» no está en «menu ejecutivo», aunque la «e» y la «m» sí.
    expect(promocionesVisibles([larga], "em")).toEqual([]);
    expect(promocionesVisibles([larga], "me ej").map((p) => p.id)).toEqual(["larga"]);
  });
});
