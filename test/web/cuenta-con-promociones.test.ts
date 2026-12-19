import { describe, expect, it } from "vitest";
import {
  agregarALaCuenta,
  agregarPromocionALaCuenta,
  cambiarCantidad,
  detalleDeLaPromocion,
  lineasDelPedido,
  moverCantidad,
  pedidoDeCotizacion,
  quitarDeLaCuenta,
  type LineaDeLaVenta,
} from "../../apps/web/ui/plantillas/venta/modelo-de-la-cuenta";
import type {
  PromocionElegida,
  PromocionParaLaVenta,
} from "../../apps/web/ui/plantillas/venta/modelo-de-venta-de-promocion";

/** La promoción en la cuenta local del mostrador (E8-T10, PR-E2b): una línea por cada agregado, lo elegido y nunca un precio; lo que viaja al cotizar y al cobrar. */
const PROMO: PromocionParaLaVenta = {
  id: "promo-1",
  nombre: "Menú ejecutivo",
  precio: "5000.000000",
  lugares: [
    {
      cantidad: 1,
      fijo: true,
      elegibles: [{ productoId: "hamburguesa", nombre: "Hamburguesa", medidas: [], grupos: [] }],
    },
    {
      cantidad: 2,
      fijo: false,
      elegibles: [
        {
          productoId: "cafe",
          nombre: "Café",
          medidas: [
            { id: "m-chico", nombre: "Chico" },
            { id: "m-grande", nombre: "Grande" },
          ],
          grupos: [],
        },
        {
          productoId: "jugo",
          nombre: "Jugo",
          medidas: [],
          grupos: [
            {
              id: "g-sabor",
              nombre: "Sabor",
              obligatorio: true,
              admiteVarias: false,
              opciones: [
                { id: "o-naranja", nombre: "Naranja" },
                { id: "o-pomelo", nombre: "Pomelo" },
              ],
            },
          ],
        },
      ],
    },
  ],
};

const ELEGIDA: PromocionElegida = {
  promocionId: "promo-1",
  elecciones: [
    { posicion: 1, unidad: 1, opcionIds: [] },
    { posicion: 2, unidad: 1, productoId: "cafe", varianteOpcionId: "m-grande", opcionIds: [] },
    { posicion: 2, unidad: 2, productoId: "jugo", opcionIds: ["o-pomelo"] },
  ],
};

const SIMPLE = { productoId: "p1", varianteId: null, opcionIds: [], cantidad: 10000 };

describe("agregar una promoción a la cuenta", () => {
  it("es una línea nueva: guarda lo elegido, 1 unidad y ningún precio", () => {
    const cuenta = agregarPromocionALaCuenta([], ELEGIDA, "linea-1");
    expect(cuenta).toEqual([
      {
        clave: "linea-1",
        productoId: "promo-1",
        varianteId: null,
        opcionIds: [],
        cantidad: 10000,
        revision: 0,
        promocion: ELEGIDA,
      },
    ]);
    expect(Object.keys(cuenta[0] ?? {})).not.toContain("precio");
  });

  it("dos promociones iguales son dos líneas, cada una con su clave", () => {
    const una = agregarPromocionALaCuenta([], ELEGIDA, "a");
    const dos = agregarPromocionALaCuenta(una, ELEGIDA, "b");
    expect(dos.map((l) => l.clave)).toEqual(["a", "b"]);
  });

  it("no toca la cuenta anterior ni se junta con un producto del mismo id", () => {
    const antes = agregarALaCuenta([], SIMPLE);
    const despues = agregarPromocionALaCuenta(antes, ELEGIDA, "a");
    expect(antes).toHaveLength(1);
    expect(despues).toHaveLength(2);
    const conProducto = agregarALaCuenta(despues, { ...SIMPLE, productoId: "promo-1" });
    expect(conProducto).toHaveLength(3);
  });

  it("su cantidad no se corrige ni se mueve; las demás líneas sí", () => {
    const cuenta = agregarPromocionALaCuenta(agregarALaCuenta([], SIMPLE), ELEGIDA, "a");
    const promo = cuenta[1] as LineaDeLaVenta;
    const producto = cuenta[0] as LineaDeLaVenta;
    expect(cambiarCantidad(cuenta, "a", 50000)[1]).toEqual(promo);
    expect(moverCantidad(cuenta, "a", 10000, 1)[1]).toEqual(promo);
    expect(moverCantidad(cuenta, "a", 10000, -1)[1]).toEqual(promo);
    expect(cambiarCantidad(cuenta, producto.clave, 50000)[0]?.cantidad).toBe(50000);
    expect(moverCantidad(cuenta, producto.clave, 10000, 1)[0]?.cantidad).toBe(20000);
  });

  it("«Quitar» la saca y deja las demás", () => {
    const cuenta = agregarPromocionALaCuenta(agregarALaCuenta([], SIMPLE), ELEGIDA, "a");
    expect(quitarDeLaCuenta(cuenta, "a").map((l) => l.clave)).toEqual([cuenta[0]?.clave]);
  });
});

describe("lo que viaja al cotizar y al cobrar", () => {
  const cuenta = agregarPromocionALaCuenta(agregarALaCuenta([], SIMPLE), ELEGIDA, "a");

  it("cotizar: el producto como siempre y la promoción como el combo y sus elecciones, sin cantidad ni precio", () => {
    expect(pedidoDeCotizacion(cuenta).lineas).toEqual([
      { productoId: "p1", opcionIds: [], cantidad: "1" },
      { promocion: { productoId: "promo-1", elecciones: ELEGIDA.elecciones } },
    ]);
  });

  it("cobrar: la promoción lleva su lineaId y el combo con sus elecciones", () => {
    const ids = new Map([
      [cuenta[0]?.clave ?? "", "id-producto"],
      ["a", "id-promo"],
    ]);
    expect(lineasDelPedido(ids, cuenta)).toEqual([
      { lineaId: "id-producto", productoId: "p1", opcionIds: [], cantidad: "1" },
      { lineaId: "id-promo", promocion: { productoId: "promo-1", elecciones: ELEGIDA.elecciones } },
    ]);
  });

  it("cobrar: si a la promoción le falta su id no hay pedido (nunca a medias)", () => {
    expect(lineasDelPedido(new Map([[cuenta[0]?.clave ?? "", "id-producto"]]), cuenta)).toBeNull();
  });
});

describe("el detalle de la promoción en la cuenta", () => {
  const linea = agregarPromocionALaCuenta([], ELEGIDA, "a")[0] as LineaDeLaVenta;

  it("un renglón por unidad: el plato (el fijo también), la medida y las opciones, por su nombre", () => {
    expect(detalleDeLaPromocion(PROMO, linea)).toEqual([
      "Hamburguesa",
      "Café · Grande",
      "Jugo · Pomelo",
    ]);
  });

  it("lo que la promoción ya no ofrece no se muestra", () => {
    const sinPlato = agregarPromocionALaCuenta(
      [],
      {
        promocionId: "promo-1",
        elecciones: [{ posicion: 2, unidad: 1, productoId: "viejo", opcionIds: [] }],
      },
      "b",
    )[0] as LineaDeLaVenta;
    expect(detalleDeLaPromocion(PROMO, sinPlato)).toEqual([]);
    const sinLugar = agregarPromocionALaCuenta(
      [],
      { promocionId: "promo-1", elecciones: [{ posicion: 9, unidad: 1, opcionIds: [] }] },
      "c",
    )[0] as LineaDeLaVenta;
    expect(detalleDeLaPromocion(PROMO, sinLugar)).toEqual([]);
    const medidaVieja = agregarPromocionALaCuenta(
      [],
      {
        promocionId: "promo-1",
        elecciones: [
          {
            posicion: 2,
            unidad: 1,
            productoId: "cafe",
            varianteOpcionId: "m-vieja",
            opcionIds: ["x"],
          },
        ],
      },
      "d",
    )[0] as LineaDeLaVenta;
    expect(detalleDeLaPromocion(PROMO, medidaVieja)).toEqual(["Café"]);
  });

  it("una línea que no es una promoción no tiene detalle de promoción", () => {
    expect(detalleDeLaPromocion(PROMO, agregarALaCuenta([], SIMPLE)[0] as LineaDeLaVenta)).toEqual(
      [],
    );
  });
});
