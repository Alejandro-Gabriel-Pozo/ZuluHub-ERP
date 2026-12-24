import { describe, expect, it } from "vitest";
import {
  armarElPedido,
  armarElPedidoDeRecepcion,
  cambiosAlElegirComoSeCompra,
  nombreDeUnidad,
  opcionesDeComoSeCompra,
  opcionesDeLosProductos,
  opcionesDeUnidad,
  PRECIO_POR_LA_PRESENTACION,
  presentacionElegida,
  REMITO_VACIO,
  renglonCompleto,
  renglonesParaCotizar,
  renglonNuevo,
  resumenDeRenglon,
  sinLosYaAgregados,
  type RenglonEscrito,
} from "../../apps/web/ui/plantillas/compras/nueva/modelo-de-nueva-compra";

/** Los bordes del modelo de «Nueva compra»: renglones sin los campos opcionales, el pedido de recepción y lo que se ofrece en el buscador. */
const bife = { productoId: "p1", nombre: "Bife", unidadBase: "KILOGRAMO" };
const caja = { id: "pr-caja", nombre: "Caja ×12", cantidad: "12.0000", dePesoVariable: false };
const pieza = { id: "pr-pieza", nombre: "Pieza", cantidad: "4.0000", dePesoVariable: true };

/** Un renglón sin ninguno de los campos opcionales (así lo arma «Recibir contra una orden»). */
const pelado: RenglonEscrito = {
  id: 1,
  productoId: "p1",
  nombre: "Bife",
  unidadBase: "KILOGRAMO",
  unidadDeCompra: "KILOGRAMO",
  cantidad: "2",
  unidadDePrecio: "KILOGRAMO",
  precio: "",
};
const enPieza: RenglonEscrito = {
  ...pelado,
  presentaciones: [pieza],
  presentacionId: "pr-pieza",
};

describe("«Nueva compra»: renglones sin los campos opcionales", () => {
  it("«por la presentación» es el valor que entiende el servidor", () => {
    expect(PRECIO_POR_LA_PRESENTACION).toBe("PRESENTACION");
  });

  it("sin presentaciones ni elección no hay presentación elegida y se ofrecen solo las unidades", () => {
    expect(presentacionElegida(pelado)).toBeNull();
    expect(presentacionElegida({ ...pelado, presentacionId: "pr-caja" })).toBeNull();
    expect(opcionesDeComoSeCompra(pelado)).toEqual(opcionesDeUnidad("KILOGRAMO"));
    expect(cambiosAlElegirComoSeCompra(pelado, "presentacion:pr-caja")).toEqual({});
  });

  it("la presentación elegida es la del id, no la primera de la lista; sin elección no se toma ninguna", () => {
    const dos = { ...pelado, presentaciones: [caja, pieza] };
    expect(presentacionElegida({ ...dos, presentacionId: "pr-pieza" })).toEqual(pieza);
    expect(presentacionElegida({ ...dos, presentacionId: "otra" })).toBeNull();
    // Una presentación con id vacío no cuenta como elegida cuando no se eligió nada.
    expect(presentacionElegida({ ...pelado, presentaciones: [{ ...caja, id: "" }] })).toBeNull();
  });

  it("peso variable sin peso escrito (ausente): incompleto y no sale pesoReal", () => {
    expect(renglonCompleto(enPieza)).toBe(false);
    expect(renglonesParaCotizar([enPieza])).toEqual([]);
    expect(armarElPedido("prov", null, REMITO_VACIO, [enPieza]).renglones[0]).toMatchObject({
      presentacionId: "pr-pieza",
      pesoReal: null,
    });
  });

  it("«por la presentación» sin presentación elegida sale «por unidad»: nunca un precio por algo que no está", () => {
    const r = { ...pelado, precio: "100", unidadDePrecio: PRECIO_POR_LA_PRESENTACION };
    expect(renglonesParaCotizar([r])[0]).toMatchObject({
      precioPor: "UNIDAD",
      unidadDePrecioId: PRECIO_POR_LA_PRESENTACION,
    });
  });

  it("con presentación elegida, un precio por kilo sigue siendo por unidad (dinero)", () => {
    const r = { ...enPieza, pesoReal: "8.5", precio: "100" };
    expect(renglonesParaCotizar([r])[0]).toMatchObject({
      precioPor: "UNIDAD",
      unidadDePrecioId: "KILOGRAMO",
      precio: "100",
    });
  });

  it("un peso en blanco sale como «sin peso», nunca como texto vacío", () => {
    const r = { ...enPieza, pesoReal: "" };
    expect(armarElPedido("prov", null, REMITO_VACIO, [r]).renglones[0]?.pesoReal).toBeNull();
  });

  it("elegir una unidad conserva el «Precio por» que la persona había elegido", () => {
    const r = { ...pelado, unidadDePrecio: "GRAMO" };
    expect(cambiosAlElegirComoSeCompra(r, "KILOGRAMO")).toEqual({
      presentacionId: "",
      pesoReal: "",
      unidadDeCompra: "KILOGRAMO",
    });
  });

  it("pasar a una de peso variable conserva un «Precio por» unidad que ya estaba elegido", () => {
    const r = { ...pelado, presentaciones: [pieza], unidadDePrecio: "GRAMO" };
    expect(cambiosAlElegirComoSeCompra(r, "presentacion:pr-pieza").unidadDePrecio).toBe("GRAMO");
  });

  it("una unidad base desconocida no deja un espacio suelto en la etiqueta ni en «Entra a tu stock»", () => {
    const r = { ...pelado, unidadBase: "PARSEC", presentaciones: [caja] };
    expect(opcionesDeComoSeCompra(r)[0]?.etiqueta).toBe("Caja ×12 (12)");
    const resumen = resumenDeRenglon(
      r,
      {
        productoId: "p1",
        cantidadEnStock: "2.0000",
        importe: null,
        costoPorUnidadDeStock: null,
        entraAlStock: true,
      },
      { entraATuStock: "Entra", costoPorUnidadDeStock: "Costo", sinPrecio: "Sin precio" },
    );
    expect(resumen?.entra).toBe("Entra: 2");
  });
});

describe("«Nueva compra»: la factura viaja solo cuando la hay", () => {
  it("«Sin factura» no manda la clave; «Con factura» la manda tal cual", () => {
    expect(armarElPedido("prov", "dep", REMITO_VACIO, [])).toStrictEqual({
      proveedorId: "prov",
      depositoId: "dep",
      remito: REMITO_VACIO,
      renglones: [],
    });
    const factura = { numero: "1" };
    expect(armarElPedido("prov", "dep", REMITO_VACIO, [], factura).factura).toBe(factura);
  });
});

describe("«Recibir»: el pedido de recepción", () => {
  const libre = { ...pelado, id: 2, productoId: "p2", cantidad: "3", precio: "99" };
  const deLaOrden = { ...pelado, lineaDeOrden: 4 };

  it("manda producto, unidad de compra y cantidad, y nada de precio", () => {
    expect(armarElPedidoDeRecepcion("prov", REMITO_VACIO, [libre])).toStrictEqual({
      proveedorId: "prov",
      remito: REMITO_VACIO,
      renglones: [{ productoId: "p2", unidadDeCompraId: "KILOGRAMO", cantidad: "3" }],
    });
  });

  it("sin orden no se vincula nada, aunque un renglón traiga línea de orden", () => {
    expect(armarElPedidoDeRecepcion("prov", REMITO_VACIO, [deLaOrden])).not.toHaveProperty(
      "contraOrden",
    );
  });

  it("contra una orden vincula por posición (desde 1) solo los renglones que son de la orden", () => {
    const pedido = armarElPedidoDeRecepcion("prov", REMITO_VACIO, [libre, deLaOrden], "oc-1");
    expect(pedido.contraOrden).toStrictEqual([{ linea: 2, ordenId: "oc-1", lineaDeOrden: 4 }]);
    expect(pedido.proveedorId).toBe("prov");
    expect(pedido.renglones).toHaveLength(2);
  });
});

describe("«Nueva compra»: el buscador de productos", () => {
  const otro = { productoId: "p2", nombre: "Harina", unidadBase: "KILOGRAMO" };

  it("con varios renglones saca todos los que ya están, no solo cuando todos son el mismo", () => {
    const renglones = [renglonNuevo(1, bife), renglonNuevo(2, { ...bife, productoId: "p3" })];
    expect(sinLosYaAgregados([bife, otro], renglones)).toEqual([otro]);
  });

  it("cada opción lleva el producto, su nombre y su unidad base como detalle", () => {
    expect(opcionesDeLosProductos([bife, otro], [renglonNuevo(1, bife)])).toStrictEqual([
      { valor: "p2", etiqueta: "Harina", detalle: nombreDeUnidad("KILOGRAMO") },
    ]);
  });
});
