import { describe, expect, it } from "vitest";
import { contenidoDesdeEntrada, type EntradaDeContenido, type EntradaDeRenglon } from "./contenido";

const renglon = (cambios: Partial<EntradaDeRenglon> = {}): EntradaDeRenglon => ({
  fecha: null,
  descripcion: "Almuerzo",
  cantidad: "2",
  precioUnitario: "100.50",
  descuento: null,
  alicuota: "21",
  unidad: null,
  codigo: null,
  ...cambios,
});

const entrada = (cambios: Partial<EntradaDeContenido> = {}): EntradaDeContenido => ({
  parteId: "p",
  modoDePrecio: "IVA_INCLUIDO",
  validezHasta: "2027-01-31",
  titulo: "Presupuesto",
  subtitulo: null,
  destinatario: null,
  servicioDesde: null,
  servicioHasta: null,
  secciones: [{ titulo: "Restaurante", descripcion: null, renglones: [renglon()] }],
  ...cambios,
});

const conRenglon = (cambios: Partial<EntradaDeRenglon>) =>
  entrada({ secciones: [{ titulo: "S", descripcion: null, renglones: [renglon(cambios)] }] });

const error = (e: EntradaDeContenido) => {
  const r = contenidoDesdeEntrada(e);
  return r.ok ? "OK" : r.error;
};

describe("el contenido de un presupuesto, en su forma canónica", () => {
  it("calcula el total y el importe de cada renglón, numera las secciones y recorta los textos", () => {
    const r = contenidoDesdeEntrada(
      entrada({
        titulo: "  Presupuesto   de enero ",
        subtitulo: "  ",
        destinatario: "Delegación",
        servicioDesde: "2027-03-07",
        servicioHasta: "2027-03-07",
        secciones: [
          {
            titulo: "Uno",
            descripcion: "Con vista",
            renglones: [renglon({ fecha: "2027-03-07" })],
          },
          {
            titulo: "Dos",
            descripcion: "",
            renglones: [renglon({ cantidad: "1.5", precioUnitario: "10", descuento: "10" })],
          },
        ],
      }),
    );
    expect(r).toEqual({
      ok: true,
      valor: {
        parteId: "p",
        modoDePrecio: "IVA_INCLUIDO",
        validezHasta: "2027-01-31",
        titulo: "Presupuesto de enero",
        subtitulo: null,
        destinatario: "Delegación",
        servicioDesde: "2027-03-07",
        servicioHasta: "2027-03-07",
        total: "214.50",
        secciones: [
          { titulo: "Uno", descripcion: "Con vista" },
          { titulo: "Dos", descripcion: null },
        ],
        renglones: [
          expect.objectContaining({ seccion: 1, fecha: "2027-03-07", importe: "201.00" }),
          expect.objectContaining({
            seccion: 2,
            fecha: null,
            descuento: "10.0000",
            importe: "13.50",
          }),
        ],
      },
    });
  });

  it("la misma cantidad y el mismo precio escritos distinto dan la misma forma", () => {
    const a = contenidoDesdeEntrada(conRenglon({ cantidad: "2", precioUnitario: "100.5" }));
    const b = contenidoDesdeEntrada(conRenglon({ cantidad: "2.000", precioUnitario: "100.500" }));
    expect(a).toEqual(b);
  });

  it.each([
    ["modo desconocido", entrada({ modoDePrecio: "OTRO" }), "MODO_DE_PRECIO_INVALIDO"],
    ["validez que no es fecha", entrada({ validezHasta: "31/01/2027" }), "FECHA_INVALIDA"],
    ["servicio desde mal", entrada({ servicioDesde: "x" }), "FECHA_INVALIDA"],
    ["servicio hasta mal", entrada({ servicioHasta: "x" }), "FECHA_INVALIDA"],
    ["período sin fin", entrada({ servicioDesde: "2027-01-01" }), "PERIODO_INVALIDO"],
    ["período sin inicio", entrada({ servicioHasta: "2027-01-01" }), "PERIODO_INVALIDO"],
    [
      "período al revés",
      entrada({ servicioDesde: "2027-01-02", servicioHasta: "2027-01-01" }),
      "PERIODO_INVALIDO",
    ],
    ["título vacío", entrada({ titulo: " " }), "TEXTO_INVALIDO"],
    ["título con marcas", entrada({ titulo: "<b>" }), "TEXTO_INVALIDO"],
    ["subtítulo largo", entrada({ subtitulo: "a".repeat(201) }), "TEXTO_INVALIDO"],
    ["destinatario con marcas", entrada({ destinatario: "<" }), "TEXTO_INVALIDO"],
    ["sin secciones", entrada({ secciones: [] }), "SECCIONES_INVALIDAS"],
    [
      "sección sin renglones",
      entrada({ secciones: [{ titulo: "S", descripcion: null, renglones: [] }] }),
      "SECCIONES_INVALIDAS",
    ],
    [
      "demasiadas secciones",
      entrada({
        secciones: Array.from({ length: 51 }, () => ({
          titulo: "S",
          descripcion: null,
          renglones: [renglon()],
        })),
      }),
      "SECCIONES_INVALIDAS",
    ],
    [
      "demasiados renglones",
      entrada({
        secciones: [
          {
            titulo: "S",
            descripcion: null,
            renglones: Array.from({ length: 201 }, () => renglon()),
          },
        ],
      }),
      "RENGLON_INVALIDO",
    ],
    [
      "título de sección vacío",
      entrada({ secciones: [{ titulo: "", descripcion: null, renglones: [renglon()] }] }),
      "TEXTO_INVALIDO",
    ],
    [
      "descripción de sección larga",
      entrada({
        secciones: [{ titulo: "S", descripcion: "a".repeat(501), renglones: [renglon()] }],
      }),
      "TEXTO_INVALIDO",
    ],
    ["fecha de renglón mal", conRenglon({ fecha: "hoy" }), "FECHA_INVALIDA"],
    ["descripción vacía", conRenglon({ descripcion: " " }), "RENGLON_INVALIDO"],
    ["alícuota inventada", conRenglon({ alicuota: "22" }), "RENGLON_INVALIDO"],
    ["cantidad con coma", conRenglon({ cantidad: "1,5" }), "RENGLON_INVALIDO"],
    ["cantidad cero", conRenglon({ cantidad: "0" }), "RENGLON_INVALIDO"],
    ["precio negativo", conRenglon({ precioUnitario: "-1" }), "RENGLON_INVALIDO"],
    ["descuento mayor que 100", conRenglon({ descuento: "101" }), "RENGLON_INVALIDO"],
    ["código con espacios", conRenglon({ codigo: "a b" }), "RENGLON_INVALIDO"],
    [
      "alícuotas en unos sí y en otros no",
      entrada({
        secciones: [
          { titulo: "S", descripcion: null, renglones: [renglon(), renglon({ alicuota: null })] },
        ],
      }),
      "ALICUOTAS_INCOMPLETAS",
    ],
    ["todo en cero", conRenglon({ precioUnitario: "0" }), "TOTAL_FUERA_DE_RANGO"],
    [
      "sin alícuota, el precio no puede ser sin IVA",
      entrada({
        modoDePrecio: "IVA_DISCRIMINADO",
        secciones: [{ titulo: "S", descripcion: null, renglones: [renglon({ alicuota: null })] }],
      }),
      "MODO_DE_PRECIO_INVALIDO",
    ],
    [
      "total que no entra",
      conRenglon({ cantidad: "99999999999999", precioUnitario: "999999999999" }),
      "TOTAL_FUERA_DE_RANGO",
    ],
  ])("rechaza: %s", (_nombre, pedido, esperado) => {
    expect(error(pedido)).toBe(esperado);
  });
});
