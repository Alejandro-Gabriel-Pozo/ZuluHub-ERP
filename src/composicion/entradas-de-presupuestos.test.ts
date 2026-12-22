import { describe, expect, it } from "vitest";
import { leerElPedidoDeCrear, leerElPedidoDeResponder } from "./entradas-de-presupuestos";

const ID = "11111111-1111-4111-8111-111111111111";
const renglon = {
  fecha: "",
  descripcion: "Almuerzo",
  cantidad: "2",
  precio: "100.50",
  descuento: " ",
  alicuota: "21",
};
const contenido = {
  parteId: ID,
  titulo: "Presupuesto",
  subtitulo: "",
  destinatario: "Delegación",
  servicioDesde: "",
  servicioHasta: "",
  validezHasta: "2027-01-31",
  secciones: [{ titulo: "Restaurante", descripcion: "", renglones: [renglon] }],
};

describe("la entrada de las pantallas de Presupuestos", () => {
  it("lo vacío es «no hay», los precios son con IVA y nunca viajan sucursal, origen ni importes", () => {
    const leido = leerElPedidoDeCrear({
      claveDeCreacion: ID,
      sucursalId: "la-que-no-se-mira",
      contenido: {
        ...contenido,
        modoDePrecio: "IVA_DISCRIMINADO",
        total: "1",
        secciones: [
          { ...contenido.secciones[0], renglones: [{ ...renglon, origen: "CARTA", importe: "1" }] },
        ],
      },
    });
    expect(leido).toEqual({
      ok: true,
      valor: {
        claveDeCreacion: ID,
        contenido: {
          parteId: ID,
          modoDePrecio: "IVA_INCLUIDO",
          validezHasta: "2027-01-31",
          titulo: "Presupuesto",
          subtitulo: null,
          destinatario: "Delegación",
          servicioDesde: null,
          servicioHasta: null,
          secciones: [
            {
              titulo: "Restaurante",
              descripcion: null,
              renglones: [
                {
                  fecha: null,
                  descripcion: "Almuerzo",
                  cantidad: "2",
                  precioUnitario: "100.50",
                  descuento: null,
                  alicuota: "21",
                  unidad: null,
                  codigo: null,
                },
              ],
            },
          ],
        },
      },
    });
  });

  it.each([
    ["sin clave", { contenido }],
    ["cliente sin forma de id", { claveDeCreacion: ID, contenido: { ...contenido, parteId: "x" } }],
    ["sin contenido", { claveDeCreacion: ID }],
    [
      "precio como número",
      {
        claveDeCreacion: ID,
        contenido: {
          ...contenido,
          secciones: [{ titulo: "S", descripcion: "", renglones: [{ ...renglon, precio: 100 }] }],
        },
      },
    ],
  ])("rechaza: %s", (_nombre, crudo) => {
    expect(leerElPedidoDeCrear(crudo).ok).toBe(false);
  });

  it("la respuesta del cliente es aceptado o rechazado, nada más", () => {
    const pedido = { presupuestoId: ID, versionEsperada: "2", respuesta: "ANULADO", motivo: "" };
    expect(leerElPedidoDeResponder(pedido).ok).toBe(false);
    expect(leerElPedidoDeResponder({ ...pedido, respuesta: "ACEPTADO" })).toMatchObject({
      ok: true,
      valor: { versionEsperada: 2, motivo: null },
    });
  });
});
