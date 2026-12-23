import { describe, expect, it } from "vitest";
import {
  leerElPedidoDeAnular,
  leerElPedidoDeCrear,
  leerElPedidoDeEditar,
  leerElPedidoDePlantilla,
  leerElPedidoDeReemplazar,
  leerElPedidoDeResponder,
} from "./entradas-de-presupuestos";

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

  it("editar, reemplazar y anular leen solo sus claves y convierten la versión a número", () => {
    const leido = leerElPedidoDeCrear({ claveDeCreacion: ID, contenido });
    if (!leido.ok) throw new Error("el alta tiene que leerse");
    const esperado = leido.valor.contenido;
    const extra = { sucursalId: ID, empresaId: ID };
    expect(
      leerElPedidoDeEditar({ presupuestoId: ID, versionEsperada: "3", contenido, ...extra }),
    ).toEqual({
      ok: true,
      valor: { presupuestoId: ID, versionEsperada: 3, contenido: esperado },
    });
    expect(
      leerElPedidoDeReemplazar({
        claveDeCreacion: ID,
        reemplazaA: ID,
        versionEsperada: 2,
        motivo: "Otro precio",
        contenido,
        ...extra,
      }),
    ).toEqual({
      ok: true,
      valor: {
        claveDeCreacion: ID,
        reemplazaA: ID,
        versionEsperada: 2,
        motivo: "Otro precio",
        contenido: esperado,
      },
    });
    expect(
      leerElPedidoDeAnular({ presupuestoId: ID, versionEsperada: 1, motivo: "No va", ...extra }),
    ).toEqual({ ok: true, valor: { presupuestoId: ID, versionEsperada: 1, motivo: "No va" } });
  });

  it.each([
    ["editar sin versión", () => leerElPedidoDeEditar({ presupuestoId: ID, contenido })],
    [
      "reemplazar sin motivo",
      () =>
        leerElPedidoDeReemplazar({
          claveDeCreacion: ID,
          reemplazaA: ID,
          versionEsperada: 1,
          contenido,
        }),
    ],
    ["anular sin motivo", () => leerElPedidoDeAnular({ presupuestoId: ID, versionEsperada: 1 })],
  ])("rechaza: %s", (_nombre, leer) => {
    expect(leer().ok).toBe(false);
  });

  it("la respuesta del cliente es aceptado o rechazado, nada más", () => {
    const pedido = {
      presupuestoId: ID,
      versionEsperada: "2",
      respuesta: "ANULADO",
      motivo: "",
      confirmaVencido: false,
    };
    expect(leerElPedidoDeResponder(pedido).ok).toBe(false);
    expect(leerElPedidoDeResponder({ ...pedido, respuesta: "ACEPTADO" })).toMatchObject({
      ok: true,
      valor: { versionEsperada: 2, motivo: null },
    });
  });
});

describe("el pedido de la plantilla", () => {
  const datos = {
    razonSocial: "Prueba SRL",
    cuit: "30123456781",
    banco: "",
    tipoDeCuenta: "",
    cbu: "",
    alias: "",
    telefono: "",
    correo: "",
    web: "",
    direccion: "",
    firmante: "Persona",
    cargo: "Gerencia",
  };
  const id = "01a1b2c3-d4e5-7f60-8a9b-0c1d2e3f4a5b";
  const pedido = { claveDeGuardado: id, versionEsperada: 0, cabeceraId: null, firmaId: id, datos };

  it("deja pasar solo sus claves: lo que sobra no llega al caso de uso", () => {
    const r = leerElPedidoDePlantilla({
      ...pedido,
      empresaId: "otra",
      datos: { ...datos, empresaId: "otra" },
    });
    expect(r).toEqual({ ok: true, valor: pedido });
  });

  it.each([
    ["sin la clave de guardado", { ...pedido, claveDeGuardado: "x" }],
    ["versión negativa", { ...pedido, versionEsperada: -1 }],
    ["firma que no es un id", { ...pedido, firmaId: "x" }],
    ["sin un dato", { ...pedido, datos: { ...datos, cargo: undefined } }],
  ])("rechaza: %s", (_caso, crudo) => {
    expect(leerElPedidoDePlantilla(crudo).ok).toBe(false);
  });
});
