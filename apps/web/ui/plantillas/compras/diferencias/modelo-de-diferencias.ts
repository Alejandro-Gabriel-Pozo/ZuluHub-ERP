import type { DiferenciaParaLaLista } from "../../../../../../src/composicion/diferencias-web";
import { formatearImporte } from "../../../patrones/formato-fiscal";
import { facturasParaElegir } from "../cuenta/modelo-de-pagos";
import type { TextosDeDiferencias } from "./textos-de-diferencias";

/** El modelo de vista de «Diferencias de compra»: puro. */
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
}>;

const de = <T extends Readonly<Record<string, string>>>(tabla: T, clave: string): string =>
  tabla[clave] ?? "—";

export function filasDeDiferencias(
  diferencias: readonly DiferenciaParaLaLista[],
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
    };
  });
}
