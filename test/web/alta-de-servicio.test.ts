import { describe, expect, it } from "vitest";
import { armarElAlta } from "../../apps/web/ui/plantillas/catalogo/modelo-de-alta-de-producto";
import {
  entradaDeCrearProducto,
  leerElPedidoDeAlta,
} from "../../src/composicion/entradas-de-alta-de-producto";

/** «Es un servicio» en el alta: se ofrece solo con turnos; sin tildar, el pedido es el de siempre. */
const opciones = { clases: [], unidades: [], alicuotas: [], secciones: [] };
const campos = { cocina: false, carta: false };
const pedido = (extra: Record<string, unknown> = {}) => {
  const leido = leerElPedidoDeAlta({
    claveDeCreacion: "0190c2a0-0000-7000-8000-000000000001",
    claseDeUso: "VENDIBLE",
    unidadBaseId: "UNIDAD",
    nombre: "Corte",
    nombreDeCocina: "",
    codigo: "",
    codigoDeBarras: "",
    alicuota: "21",
    seccionDeCartaId: "",
    ...extra,
  });
  if (!leido.ok) throw new Error("el pedido tenía que leerse");
  return entradaDeCrearProducto(leido.valor);
};

describe("alta de un servicio", () => {
  it("la casilla se ofrece solo con turnos, en «Producto vendible» y con su aviso", () => {
    expect(armarElAlta(opciones, {}, false, campos).servicio).toBeNull();
    expect(armarElAlta(opciones).servicio).toBeNull();
    expect(armarElAlta(opciones, {}, false, { ...campos, servicio: true }).servicio).toEqual({
      etiqueta: "Es un servicio",
      aviso:
        "No se puede cambiar después. Si te equivocás, cambiale el nombre a este producto, desactivalo y creá otro.",
      clase: "VENDIBLE",
    });
  });

  it("tildada pide un servicio; sin tildar no manda el tipo", () => {
    expect(pedido({ esServicio: true }).tipo).toBe("SERVICIO");
    expect(pedido().tipo).toBeUndefined();
    expect(pedido({ esServicio: false }).tipo).toBeUndefined();
  });
});
