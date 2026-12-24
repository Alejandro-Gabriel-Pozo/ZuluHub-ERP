import { formatearImporte } from "../../../patrones/formato-fiscal";
import { facturasParaElegir } from "../cuenta/modelo-de-pagos";
import type { TextosDeDiferencias } from "./textos-de-diferencias";

/** El modelo de vista de «Diferencias de compra»: puro. */
export type DiferenciaDeLaFila = Readonly<{
  diferenciaId: string;
  comprobanteId: string;
  tipo: string;
  estado: string;
  resolucion: string | null;
  motivo: string | null;
  proveedorNombre: string | null;
  tipoDeFactura: string | null;
  puntoDeVentaDeFactura: number | null;
  numeroDeFactura: number | null;
  descripcionDeLaLinea: string | null;
  importeDeDiferencia: string | null;
  precioFacturado: string | null;
  precioDeReferencia: string | null;
  origenDelPrecioDeReferencia: string | null;
  cubierto: string;
  falta: string | null;
}>;
export type FilaDeDiferencia = Readonly<{
  diferenciaId: string;
  comprobanteId: string;
  /** Proveedor y factura. */
  titulo: string;
  /** Línea, tipo, importe y estado. */
  detalle: string;
  /** Precio facturado contra el de la orden o el de la recepción; `null` si no es de precio. */
  precios: string | null;
  motivo: string | null;
  seResuelve: boolean;
  /** «Cubierto» y «Falta», solo mientras espera un documento. */
  cobertura: string | null;
  esperaDocumento: boolean;
}>;

const de = <T extends Readonly<Record<string, string>>>(tabla: T, clave: string): string =>
  tabla[clave] ?? "—";

export function filasDeDiferencias(
  diferencias: readonly DiferenciaDeLaFila[],
  textos: TextosDeDiferencias,
): readonly FilaDeDiferencia[] {
  return diferencias.map((d) => {
    const factura = facturasParaElegir([
      {
        comprobanteId: d.comprobanteId,
        tipo: d.tipoDeFactura,
        puntoDeVenta: d.puntoDeVentaDeFactura,
        numero: d.numeroDeFactura,
        vencimientoDePago: null,
        pendiente: "0",
      },
    ])[0];
    const resolucion = d.resolucion === null ? null : de(textos.resoluciones, d.resolucion);
    const detalle = [
      d.descripcionDeLaLinea,
      de(textos.tipos, d.tipo),
      d.importeDeDiferencia === null ? null : formatearImporte(d.importeDeDiferencia),
      de(textos.estados, d.estado),
      resolucion,
    ].filter((x) => x !== null);
    const referencia = d.origenDelPrecioDeReferencia === "ORDEN" ? textos.pedido : textos.recibido;
    return {
      diferenciaId: d.diferenciaId,
      comprobanteId: d.comprobanteId,
      titulo: `${d.proveedorNombre ?? "—"} · ${factura?.nombre ?? "—"}`,
      detalle: detalle.join(" · "),
      precios:
        d.precioFacturado === null || d.precioDeReferencia === null
          ? null
          : `${textos.facturado} ${formatearImporte(d.precioFacturado)} · ${referencia} ${formatearImporte(d.precioDeReferencia)}`,
      motivo: d.motivo,
      seResuelve: d.estado === "ABIERTA",
      cobertura:
        d.falta === null
          ? null
          : `${textos.cubierto} ${formatearImporte(d.cubierto)} · ${textos.falta} ${formatearImporte(d.falta)}`,
      esperaDocumento: d.estado === "ESPERANDO_DOCUMENTO",
    };
  });
}

export type CandidatoDeLaPantalla =
  | Readonly<{
      tipo: "COMPROBANTE";
      comprobanteId: string;
      tipoDeComprobante: string | null;
      puntoDeVenta: number | null;
      numero: number | null;
      leQueda: string;
    }>
  | Readonly<{
      tipo: "DEVOLUCION";
      devolucionId: string;
      numeroDeDevolucion: number;
      linea: number;
      cantidadQueQueda: string;
    }>;

/** Lo que se puede elegir en «Vincular documento»: el valor viaja al servidor (`comprobante:<id>` o `devolucion:<id>:<línea>`) y la etiqueta nombra el documento con lo que le queda. */
export function opcionesDeDocumentos(
  documentos: readonly CandidatoDeLaPantalla[],
  textos: TextosDeDiferencias,
): readonly Readonly<{ valor: string; etiqueta: string }>[] {
  return documentos.map((d) => {
    if (d.tipo === "DEVOLUCION") {
      return {
        valor: `devolucion:${d.devolucionId}:${String(d.linea)}`,
        etiqueta: `${textos.resoluciones.DEVOLUCION} ${String(d.numeroDeDevolucion)} · ${textos.cantidad} ${d.cantidadQueQueda}`,
      };
    }
    const nombre = facturasParaElegir([
      {
        comprobanteId: d.comprobanteId,
        tipo: d.tipoDeComprobante,
        puntoDeVenta: d.puntoDeVenta,
        numero: d.numero,
        vencimientoDePago: null,
        pendiente: d.leQueda,
      },
    ])[0];
    return {
      valor: `comprobante:${d.comprobanteId}`,
      etiqueta: `${nombre?.nombre ?? "—"} · ${formatearImporte(d.leQueda)}`,
    };
  });
}
