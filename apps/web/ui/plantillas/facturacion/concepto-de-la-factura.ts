/**
 * El concepto de la factura a mano (WSFE 1, 2 o 3; dueño, A-111 C17: «Sumar servicios a la factura a mano») y, con servicios, el período y el
 * vencimiento de pago. Puro. Acá solo se frena lo que falta o está al revés, para corregirlo donde se escribe; el servidor vuelve a validar
 * todo. «Hoy» lo pone el servidor (hora de Argentina), nunca el reloj del aparato. Con «Productos» el pedido es idéntico al de antes.
 */

export type Concepto = "PRODUCTOS" | "SERVICIOS" | "PRODUCTOS_Y_SERVICIOS";

export type ConceptoEscrito = Readonly<{
  concepto: Concepto;
  desde: string;
  hasta: string;
  vence: string;
}>;

export type ConceptoDelPedido = Readonly<{
  concepto: Concepto;
  servicio: Readonly<{ desde: string; hasta: string; vencimientoDePago: string }> | null;
}>;

export const SOLO_PRODUCTOS: ConceptoDelPedido = { concepto: "PRODUCTOS", servicio: null };

export const CONCEPTOS: readonly Concepto[] = ["PRODUCTOS", "SERVICIOS", "PRODUCTOS_Y_SERVICIOS"];

export const conceptoInicial = (hoy: string): ConceptoEscrito => ({
  concepto: "PRODUCTOS",
  desde: hoy,
  hasta: hoy,
  vence: hoy,
});

export const esConServicios = (c: ConceptoEscrito): boolean => c.concepto !== "PRODUCTOS";

export type ErrorDeFecha = "FALTA" | "DESDE_POSTERIOR" | "VENCIDO";
export type ErroresDeFechas = Readonly<Partial<Record<"desde" | "hasta" | "vence", ErrorDeFecha>>>;

/** Las fechas son `AAAA-MM-DD`: el orden del texto es el orden del calendario. */
export function erroresDeFechas(c: ConceptoEscrito, hoy: string): ErroresDeFechas {
  if (!esConServicios(c)) return {};
  const errores: Partial<Record<"desde" | "hasta" | "vence", ErrorDeFecha>> = {};
  if (c.desde === "") errores.desde = "FALTA";
  if (c.hasta === "") errores.hasta = "FALTA";
  else if (c.desde !== "" && c.desde > c.hasta) errores.hasta = "DESDE_POSTERIOR";
  if (c.vence === "") errores.vence = "FALTA";
  else if (c.vence < hoy) errores.vence = "VENCIDO";
  return errores;
}

export const conceptoDelPedido = (c: ConceptoEscrito): ConceptoDelPedido =>
  esConServicios(c)
    ? {
        concepto: c.concepto,
        servicio: { desde: c.desde, hasta: c.hasta, vencimientoDePago: c.vence },
      }
    : SOLO_PRODUCTOS;
