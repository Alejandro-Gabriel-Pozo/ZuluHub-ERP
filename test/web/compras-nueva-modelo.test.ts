import { describe, expect, it } from "vitest";
import {
  alEscribirElRemito,
  remitoAMedias,
} from "../../apps/web/ui/plantillas/compras/nueva/modelo-del-remito";
import { hoyEnArgentina } from "../../apps/web/pantallas/entrada-del-listado";
import { UNIDADES } from "../../src/primitivas/unidades/unidades";
import {
  armarElPedido,
  cambiosAlElegirComoSeCompra,
  opcionesDeComoSeCompra,
  opcionesDePrecioPor,
  PRECIO_POR_LA_PRESENTACION,
  presentacionElegida,
  renglonCompleto,
  valorDeComoSeCompra,
  conRenglon,
  idSiguiente,
  nombreDeUnidad,
  opcionesDeUnidad,
  renglonNuevo,
  renglonesParaCotizar,
  REMITO_VACIO,
  resumenDeRenglon,
  sinLosYaAgregados,
  totalDelPie,
} from "../../apps/web/ui/plantillas/compras/nueva/modelo-de-nueva-compra";

const TEXTOS = {
  entraATuStock: "Entra a tu stock",
  costoPorUnidadDeStock: "Costo",
  sinPrecio: "Sin precio",
};
const bife = { productoId: "p1", nombre: "Bife", unidadBase: "KILOGRAMO" };

describe("modelo de «Nueva compra»", () => {
  it("compra en la unidad base y sin precio ni cantidad hasta que se escriben", () => {
    expect(renglonNuevo(1, bife)).toEqual({
      id: 1,
      productoId: "p1",
      nombre: "Bife",
      unidadBase: "KILOGRAMO",
      unidadDeCompra: "KILOGRAMO",
      cantidad: "",
      unidadDePrecio: "KILOGRAMO",
      precio: "",
      presentaciones: [],
      presentacionId: "",
      pesoReal: "",
      alicuotaDeLaFicha: null,
    });
  });

  it("las unidades de otra dimensión aparecen apagadas y las de la misma se pueden elegir", () => {
    const opciones = opcionesDeUnidad("KILOGRAMO");
    expect(opciones.find((o) => o.valor === "GRAMO")?.apagada).toBe(false);
    expect(opciones.find((o) => o.valor === "KILOGRAMO")?.apagada).toBe(false);
    expect(opciones.find((o) => o.valor === "LITRO")?.apagada).toBe(true);
    expect(opciones.find((o) => o.valor === "UNIDAD")?.apagada).toBe(true);
  });

  it("una unidad base que el sistema no conoce no ofrece ninguna unidad", () => {
    expect(opcionesDeUnidad("PARSEC")).toEqual([]);
    expect(nombreDeUnidad("PARSEC")).toBe("");
  });

  it("al servidor sale todo como texto: sin precio no manda unidad de precio y siempre es «por unidad»", () => {
    const r = { ...renglonNuevo(1, bife), cantidad: "2.5" };
    expect(renglonesParaCotizar([r])).toEqual([
      {
        productoId: "p1",
        presentacionId: null,
        unidadDeCompraId: "KILOGRAMO",
        cantidad: "2.5",
        pesoReal: null,
        precioPor: "UNIDAD",
        unidadDePrecioId: null,
        precio: null,
      },
    ]);
    expect(
      renglonesParaCotizar([{ ...r, precio: "1800.00", unidadDePrecio: "GRAMO" }])[0],
    ).toMatchObject({
      precio: "1800.00",
      unidadDePrecioId: "GRAMO",
    });
  });

  it("solo se cotizan los renglones con cantidad, pero el pedido lleva todos: nunca se guarda otra compra que la que se ve", () => {
    const sin = renglonNuevo(1, bife);
    const con = { ...renglonNuevo(2, { ...bife, productoId: "p2" }), cantidad: "1" };
    expect(renglonesParaCotizar([sin, con])).toHaveLength(1);
    const pedido = armarElPedido("prov", null, REMITO_VACIO, [sin, con]);
    expect(pedido.renglones).toHaveLength(2);
    expect(pedido).toMatchObject({ proveedorId: "prov", depositoId: null, remito: REMITO_VACIO });
  });

  it("muestra lo que devolvió el servidor, y «Sin precio» nunca es cero", () => {
    const r = renglonNuevo(1, bife);
    expect(resumenDeRenglon(r, undefined, TEXTOS)).toBeNull();
    expect(
      resumenDeRenglon(
        r,
        {
          productoId: "p1",
          cantidadEnStock: "2.5000",
          importe: "5000.00",
          costoPorUnidadDeStock: "2000.000000",
          entraAlStock: true,
        },
        TEXTOS,
      ),
    ).toEqual({
      entra: "Entra a tu stock: 2,5 Kilogramo",
      costo: "Costo: $ 2.000,00",
      importe: "$ 5.000,00",
    });
    // E1-01: un producto que no controla stock no entra nada: la pantalla no dice «Entra a tu stock» (el costo y el importe siguen).
    expect(
      resumenDeRenglon(
        r,
        {
          productoId: "p1",
          cantidadEnStock: "20.0000",
          importe: "30000.00",
          costoPorUnidadDeStock: "1500.000000",
          entraAlStock: false,
        },
        TEXTOS,
      ),
    ).toEqual({ entra: null, costo: "Costo: $ 1.500,00", importe: "$ 30.000,00" });
    expect(
      resumenDeRenglon(
        r,
        {
          productoId: "p1",
          cantidadEnStock: "2.5000",
          importe: null,
          costoPorUnidadDeStock: null,
          entraAlStock: true,
        },
        TEXTOS,
      ),
    ).toEqual({
      entra: "Entra a tu stock: 2,5 Kilogramo",
      costo: "Costo: Sin precio",
      importe: "Sin precio",
    });
  });

  it("un producto ya agregado no se ofrece otra vez; los ids de renglón no se repiten", () => {
    const a = renglonNuevo(1, bife);
    expect(sinLosYaAgregados([bife, { ...bife, productoId: "p2" }], [a])).toEqual([
      { ...bife, productoId: "p2" },
    ]);
    expect(idSiguiente([])).toBe(1);
    expect(idSiguiente([a, renglonNuevo(7, bife)])).toBe(8);
    expect(conRenglon([a], 1, { cantidad: "3" })[0]?.cantidad).toBe("3");
    expect(conRenglon([a], 99, { cantidad: "3" })[0]?.cantidad).toBe("");
  });

  it("el total del pie es el del servidor: «Sin precio» si falta algún precio, y nada hasta que todos los renglones tengan cantidad", () => {
    const con = { ...renglonNuevo(1, bife), cantidad: "2" };
    const sin = renglonNuevo(2, { ...bife, productoId: "p2" });
    const cotizada = (total: string | null) => ({ renglones: [], total });
    expect(totalDelPie([con], cotizada("22000.00"), "Sin precio")).toBe("$ 22.000,00");
    expect(totalDelPie([con], cotizada(null), "Sin precio")).toBe("Sin precio");
    expect(totalDelPie([con, sin], cotizada("22000.00"), "Sin precio")).toBeNull();
    expect(totalDelPie([], cotizada("1.00"), "Sin precio")).toBeNull();
    expect(totalDelPie([con], null, "Sin precio")).toBeNull();
  });
});

describe("modelo de «Nueva compra»: presentaciones (T0b)", () => {
  const caja = { id: "pr-caja", nombre: "Caja ×12", cantidad: "12.0000", dePesoVariable: false };
  const pieza = { id: "pr-pieza", nombre: "Pieza", cantidad: "4.0000", dePesoVariable: true };
  const gaseosa = {
    productoId: "p2",
    nombre: "Gaseosa",
    unidadBase: "UNIDAD",
    presentaciones: [caja],
  };
  const carne = { ...bife, presentaciones: [pieza] };

  it("«por la presentación» no se confunde con ninguna unidad", () => {
    expect(Object.hasOwn(UNIDADES, PRECIO_POR_LA_PRESENTACION)).toBe(false);
  });

  it("sin presentaciones el selector ofrece lo de siempre", () => {
    const r = renglonNuevo(1, bife);
    expect(opcionesDeComoSeCompra(r)).toEqual(opcionesDeUnidad("KILOGRAMO"));
    expect(opcionesDePrecioPor(r)).toEqual(opcionesDeUnidad("KILOGRAMO"));
    expect(valorDeComoSeCompra(r)).toBe("KILOGRAMO");
    expect(presentacionElegida(r)).toBeNull();
  });

  it("ofrece las presentaciones primero y después las unidades; el rótulo sale del dato", () => {
    const opciones = opcionesDeComoSeCompra(renglonNuevo(1, gaseosa));
    expect(opciones[0]).toEqual({
      valor: "presentacion:pr-caja",
      etiqueta: "Caja ×12 (12 Unidad)",
      apagada: false,
    });
    expect(opciones).toHaveLength(1 + opcionesDeUnidad("UNIDAD").length);
  });

  it("elegir una presentación fija la unidad base, limpia el peso, manda su id y deja «Precio por» la presentación (E1-02)", () => {
    const r0 = { ...renglonNuevo(1, gaseosa), cantidad: "3", precio: "12000" };
    const r = { ...r0, ...cambiosAlElegirComoSeCompra(r0, "presentacion:pr-caja") };
    expect(valorDeComoSeCompra(r)).toBe("presentacion:pr-caja");
    expect(r.unidadDePrecio).toBe(PRECIO_POR_LA_PRESENTACION);
    expect(renglonesParaCotizar([r])).toEqual([
      {
        productoId: "p2",
        presentacionId: "pr-caja",
        unidadDeCompraId: "UNIDAD",
        cantidad: "3",
        pesoReal: null,
        precioPor: "PRESENTACION",
        unidadDePrecioId: null,
        precio: "12000",
      },
    ]);
    expect(opcionesDePrecioPor(r)[0]).toEqual({
      valor: PRECIO_POR_LA_PRESENTACION,
      etiqueta: "Caja ×12",
      apagada: false,
    });
  });

  it("E1-02: el precio de la caja se manda como precio por la presentación, nunca como precio de una unidad; el pedido a guardar dice lo mismo que el que se cotiza", () => {
    const r0 = { ...renglonNuevo(1, gaseosa), cantidad: "1", precio: "24000" };
    const r = { ...r0, ...cambiosAlElegirComoSeCompra(r0, "presentacion:pr-caja") };
    const pedido = armarElPedido("prov", null, REMITO_VACIO, [r]);
    expect(pedido.renglones[0]).toMatchObject({
      precioPor: "PRESENTACION",
      unidadDePrecioId: null,
      precio: "24000",
    });
    expect(pedido.renglones[0]).toEqual(renglonesParaCotizar([r])[0]);
  });

  it("E1-02: cambiar «Cómo se compra» de una presentación a otra, a una unidad y de vuelta deja «Precio por» coherente cada vez", () => {
    const r0 = renglonNuevo(1, gaseosa);
    expect(r0.unidadDePrecio).toBe("UNIDAD");
    const enCaja = { ...r0, ...cambiosAlElegirComoSeCompra(r0, "presentacion:pr-caja") };
    expect(enCaja.unidadDePrecio).toBe(PRECIO_POR_LA_PRESENTACION);
    const enUnidad = { ...enCaja, ...cambiosAlElegirComoSeCompra(enCaja, "UNIDAD") };
    expect(enUnidad.unidadDePrecio).toBe("UNIDAD");
    expect(enUnidad.presentacionId).toBe("");
    const otraVezEnCaja = {
      ...enUnidad,
      ...cambiosAlElegirComoSeCompra(enUnidad, "presentacion:pr-caja"),
    };
    expect(otraVezEnCaja.unidadDePrecio).toBe(PRECIO_POR_LA_PRESENTACION);
  });

  it("E1-02: una presentación de peso variable sigue cobrándose por unidad (el peso real), y si «Precio por» era la presentación de la anterior vuelve a la base", () => {
    const r0 = renglonNuevo(1, carne);
    const enPieza = { ...r0, ...cambiosAlElegirComoSeCompra(r0, "presentacion:pr-pieza") };
    expect(enPieza.unidadDePrecio).toBe("KILOGRAMO");
    const deCaja = { ...r0, unidadDePrecio: PRECIO_POR_LA_PRESENTACION };
    expect(cambiosAlElegirComoSeCompra(deCaja, "presentacion:pr-pieza").unidadDePrecio).toBe(
      "KILOGRAMO",
    );
  });

  it("E1-02: si la persona eligió «Precio por» una unidad a propósito, pasar a otra presentación de cantidad fija lo vuelve a la presentación (nunca queda un precio ambiguo)", () => {
    const r0 = { ...renglonNuevo(1, gaseosa), unidadDePrecio: "UNIDAD" };
    expect(cambiosAlElegirComoSeCompra(r0, "presentacion:pr-caja").unidadDePrecio).toBe(
      PRECIO_POR_LA_PRESENTACION,
    );
  });

  it("precio por la presentación: sale precioPor PRESENTACION y sin unidad de precio", () => {
    const r0 = { ...renglonNuevo(1, gaseosa), cantidad: "2", precio: "12000.00" };
    const r1 = { ...r0, ...cambiosAlElegirComoSeCompra(r0, "presentacion:pr-caja") };
    const r = { ...r1, unidadDePrecio: PRECIO_POR_LA_PRESENTACION };
    expect(renglonesParaCotizar([r])[0]).toMatchObject({
      presentacionId: "pr-caja",
      precioPor: "PRESENTACION",
      unidadDePrecioId: null,
      precio: "12000.00",
    });
  });

  it("volver a una unidad borra la presentación y el peso, y un «Precio por» la presentación vuelve a la base", () => {
    const r0 = { ...renglonNuevo(1, carne), cantidad: "2" };
    const r1 = { ...r0, ...cambiosAlElegirComoSeCompra(r0, "presentacion:pr-pieza") };
    const r2 = { ...r1, pesoReal: "8.5", unidadDePrecio: PRECIO_POR_LA_PRESENTACION };
    const r3 = { ...r2, ...cambiosAlElegirComoSeCompra(r2, "KILOGRAMO") };
    expect(r3).toMatchObject({
      presentacionId: "",
      pesoReal: "",
      unidadDeCompra: "KILOGRAMO",
      unidadDePrecio: "KILOGRAMO",
    });
    expect(renglonesParaCotizar([r3])[0]).toMatchObject({ presentacionId: null, pesoReal: null });
  });

  it("«Recibir» (sin presentaciones) no ofrece ninguna aunque el producto las tenga", () => {
    const r = renglonNuevo(1, gaseosa, false);
    expect(r.presentaciones).toEqual([]);
    expect(opcionesDeComoSeCompra(r)).toEqual(opcionesDeUnidad("UNIDAD"));
  });

  it("una presentación que no es de las ofrecidas no se supone: no cambia nada", () => {
    const r = renglonNuevo(1, gaseosa);
    expect(cambiosAlElegirComoSeCompra(r, "presentacion:otra")).toEqual({});
  });

  it("peso variable: sin peso el renglón está incompleto (no se cotiza ni cuenta para el total); con peso sale el pesoReal", () => {
    const r0 = { ...renglonNuevo(1, carne), cantidad: "2" };
    const r = { ...r0, ...cambiosAlElegirComoSeCompra(r0, "presentacion:pr-pieza") };
    expect(renglonCompleto(r)).toBe(false);
    expect(renglonesParaCotizar([r])).toEqual([]);
    expect(totalDelPie([r], { renglones: [], total: "1.00" }, "Sin precio")).toBeNull();
    const conPeso = { ...r, pesoReal: "8.5" };
    expect(renglonCompleto(conPeso)).toBe(true);
    expect(renglonesParaCotizar([conPeso])[0]).toMatchObject({
      presentacionId: "pr-pieza",
      pesoReal: "8.5",
    });
  });

  it("peso fijo: aunque quedara un peso escrito, no se manda (el servidor lo rechaza)", () => {
    const r0 = { ...renglonNuevo(1, gaseosa), cantidad: "2" };
    const r = {
      ...r0,
      ...cambiosAlElegirComoSeCompra(r0, "presentacion:pr-caja"),
      pesoReal: "5",
    };
    expect(renglonesParaCotizar([r])[0]).toMatchObject({ pesoReal: null });
  });
});

describe("la fecha del remito propone el día de hoy al empezar a escribirlo", () => {
  const HOY = "2026-12-10";
  const remito = (puntoDeVenta: string, numero: string, fecha = "") => ({
    puntoDeVenta,
    numero,
    fecha,
  });

  it("en blanco sigue en blanco: sin remito no se manda ninguna fecha (el servidor rechaza un remito a medio llenar)", () => {
    expect(alEscribirElRemito(REMITO_VACIO, false, HOY)).toEqual({
      remito: REMITO_VACIO,
      fechaSugerida: false,
    });
  });

  it("al escribir el número o el punto de venta, la fecha propone hoy", () => {
    expect(alEscribirElRemito(remito("", "7"), false, HOY)).toEqual({
      remito: remito("", "7", HOY),
      fechaSugerida: true,
    });
    expect(alEscribirElRemito(remito("2", ""), false, HOY)).toEqual({
      remito: remito("2", "", HOY),
      fechaSugerida: true,
    });
  });

  it("una fecha escrita a mano nunca se pisa", () => {
    expect(alEscribirElRemito(remito("2", "7", "2026-11-05"), false, HOY)).toEqual({
      remito: remito("2", "7", "2026-11-05"),
      fechaSugerida: false,
    });
  });

  it("si se borran el punto de venta y el número y la fecha era la propuesta, vuelve a «sin remito»; si la escribió la persona, queda (y el servidor la rechaza: no se descarta en silencio)", () => {
    expect(alEscribirElRemito(remito("", "", HOY), true, HOY)).toEqual({
      remito: REMITO_VACIO,
      fechaSugerida: false,
    });
    expect(alEscribirElRemito(remito("", "", "2026-11-05"), false, HOY)).toEqual({
      remito: remito("", "", "2026-11-05"),
      fechaSugerida: false,
    });
    // Con uno de los dos todavía escrito, la propuesta se mantiene.
    expect(alEscribirElRemito(remito("2", "", HOY), true, HOY)).toEqual({
      remito: remito("2", "", HOY),
      fechaSugerida: true,
    });
  });

  it("medianoche en Argentina (UTC-3): hoy es el día de Argentina, no el del servidor en UTC", () => {
    // 23:59:59 del 10/12 en Argentina ya es 11/12 en UTC (02:59:59Z): el remito propone el 10.
    const antes = hoyEnArgentina(new Date("2026-12-11T02:59:59Z"));
    expect(antes).toBe("2026-12-10");
    expect(alEscribirElRemito(remito("", "7"), false, antes).remito.fecha).toBe("2026-12-10");
    // 00:00:00 del 11/12 en Argentina son las 03:00:00Z: ahí recién cambia el día.
    const despues = hoyEnArgentina(new Date("2026-12-11T03:00:00Z"));
    expect(despues).toBe("2026-12-11");
    expect(alEscribirElRemito(remito("", "7"), false, despues).remito.fecha).toBe("2026-12-11");
  });

  it("remito a medias (H10): con algo escrito y algo vacío «Comprar» no se enciende; completo o en blanco, sí", () => {
    expect(remitoAMedias(REMITO_VACIO)).toBe(false);
    expect(remitoAMedias(remito("1", "7", HOY))).toBe(false);
    expect(remitoAMedias(remito("1", "7", ""))).toBe(true);
    expect(remitoAMedias(remito("", "7", HOY))).toBe(true);
    expect(remitoAMedias(remito("1", "", HOY))).toBe(true);
    expect(remitoAMedias(remito(" ", "", ""))).toBe(false);
  });
});
