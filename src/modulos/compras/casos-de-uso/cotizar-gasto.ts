import { renglonesConSuNeto } from "../dominio/gasto";
import { cotizarFacturaDentro, type EntradaDeCotizarFactura } from "./lectura-para-comprar";

/** Lo que se cotiza de un gasto: la factura, con cada renglón por su neto o, con `netoARepartir`, por su porcentaje. */
export type EntradaDeCotizarGasto = Omit<EntradaDeCotizarFactura, "lineas"> &
  Readonly<{
    netoARepartir?: string;
    lineas: readonly Readonly<{
      cantidadFacturada: string;
      precioNeto?: string;
      porcentaje?: string;
      alicuota: string | null;
    }>[];
  }>;

/** La cuenta del alta: por porcentaje, primero los netos de cada renglón con la misma función que usa al guardar. */
export function cotizarElGastoDentro(
  entrada: EntradaDeCotizarGasto,
): ReturnType<typeof cotizarFacturaDentro> {
  const { netoARepartir, lineas, ...factura } = entrada;
  const conNeto = renglonesConSuNeto(netoARepartir, lineas, "precioNeto");
  if (!conNeto.ok) return conNeto;
  return cotizarFacturaDentro({
    ...factura,
    lineas: lineas.map((l, i) => {
      const neto = conNeto.valor[i]?.["precioNeto"];
      return {
        cantidadFacturada: l.cantidadFacturada,
        precioNeto: typeof neto === "string" ? neto : "",
        alicuota: l.alicuota,
      };
    }),
  });
}
