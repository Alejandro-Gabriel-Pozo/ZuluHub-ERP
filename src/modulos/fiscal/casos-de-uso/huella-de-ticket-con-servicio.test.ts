import { describe, expect, it } from "vitest";
import { cantidadDesdeTexto } from "../../../primitivas/cantidad/cantidad";
import { precioUnitarioDesdeTexto } from "../../../primitivas/dinero/precio-unitario";
import type { FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import type { TipoDeOrigenDeFacturaDeOrigen } from "../dominio/comprobante-emitido";
import { origenId, puntoDeVentaId } from "../dominio/identificadores";
import type { EntradaDeComprobanteManual } from "./emitir-comprobante";
import { huellaDeLaFacturaDeOrigen } from "./entradas-de-emision";

const ID = "11111111-1111-4111-8111-111111111111";

const entrada = (
  cambios: Partial<EntradaDeComprobanteManual> = {},
): EntradaDeComprobanteManual => ({
  clave: ID,
  puntoDeVentaId: puntoDeVentaId(ID),
  concepto: "PRODUCTOS",
  servicio: null,
  modoDePrecio: "IVA_INCLUIDO",
  receptor: { condicionIva: "CONSUMIDOR_FINAL" } as EntradaDeComprobanteManual["receptor"],
  renglones: [
    {
      descripcion: "Café",
      cantidad: cantidadDesdeTexto("1"),
      unidad: null,
      codigo: null,
      precioUnitario: precioUnitarioDesdeTexto("1000"),
      descuento: null,
      alicuota: "21",
    },
  ],
  condicionDeVenta: ["CONTADO"],
  ...cambios,
});
const huella = (tipo: TipoDeOrigenDeFacturaDeOrigen, e: EntradaDeComprobanteManual) =>
  huellaDeLaFacturaDeOrigen({ tipo, id: origenId(ID) }, e);
const servicio = (vence: string) => ({
  concepto: "SERVICIOS" as const,
  servicio: {
    desde: "2026-12-10" as FechaCivil,
    hasta: "2026-12-10" as FechaCivil,
    vencimientoDePago: vence as FechaCivil,
  },
});

describe("la huella de la factura de un ticket", () => {
  it("de solo bienes no cambió: es la que ya está guardada en los comprobantes emitidos", () => {
    expect(huella("EJEMPLAR_DE_TICKET", entrada())).toMatchInlineSnapshot(
      `"67ff35251712ae33ed308951783b3e0aa2587440d5df574736de687192a9aea3"`,
    );
  });

  it("con servicios no depende del día en que se emite (el vencimiento de pago)", () => {
    for (const tipo of ["EJEMPLAR_DE_TICKET", "REEMISION_DE_TICKET"] as const) {
      expect(huella(tipo, entrada(servicio("2026-12-10")))).toBe(
        huella(tipo, entrada(servicio("2026-12-11"))),
      );
    }
    expect(huella("EJEMPLAR_DE_TICKET", entrada(servicio("2026-12-10")))).not.toBe(
      huella("EJEMPLAR_DE_TICKET", entrada()),
    );
  });

  it("en los demás orígenes el vencimiento sigue siendo parte del pedido, como siempre", () => {
    expect(huella("RESERVA", entrada(servicio("2026-12-10")))).not.toBe(
      huella("RESERVA", entrada(servicio("2026-12-11"))),
    );
  });
});
