import { FORMA_DEL_IMPORTE } from "../../../primitivas/dinero/forma-del-importe";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { lineaEsACero } from "./cortesia";
import {
  precioUnitarioDesdeTexto,
  type PrecioUnitario,
} from "../../../primitivas/dinero/precio-unitario";

/**
 * PRECIO ABIERTO (decisiones 169 y 179; E4 §3.4): un producto sin precio cargado se vende escribiendo el importe en la venta. Lo escribe quien
 * agrega la línea (los tres roles), se guarda como `precio_unitario` con origen `ABIERTO`, con quién y cuándo en la auditoría. El servidor
 * manda: si el catálogo trae precio (de la empresa o de la sucursal), un importe enviado por el cliente se RECHAZA; si no trae y no se envió
 * nada, no se vende. El importe es dinero exacto: dígitos y hasta 2 decimales con punto, sin signo, de hasta 9 enteros (cota de la base); el
 * 0 es válido y pasa por la confirmación de venta a $0 (decisión 155).
 * CAMBIAR EL IMPORTE AL CARGAR A LA HABITACIÓN (dueño, 01/01/2027, DEC-VEN-196): un producto CON precio puede llevar otro importe unitario, mayor que cero, que se guarda igual que un precio abierto
 * (`ABIERTO`). Quién puede y en qué operación lo decide el caso de uso; un producto sin precio no entra por este camino.
 * Códigos: `IMPORTE_INVALIDO`, `PRECIO_ABIERTO_NO_PERMITIDO`, `PRODUCTO_SIN_PRECIO`.
 */
export type ErrorDePrecioAbierto =
  "IMPORTE_INVALIDO" | "PRECIO_ABIERTO_NO_PERMITIDO" | "PRODUCTO_SIN_PRECIO";

export function importeDePrecioAbierto(
  texto: string,
): Resultado<PrecioUnitario, "IMPORTE_INVALIDO"> {
  return FORMA_DEL_IMPORTE.test(texto)
    ? ok(precioUnitarioDesdeTexto(texto))
    : err("IMPORTE_INVALIDO");
}

export type PrecioDeLaLinea = Readonly<{
  origen: "CATALOGO" | "ABIERTO";
  precioUnitario: PrecioUnitario;
  /** Presente solo si reemplaza a un precio de catálogo: ese precio, para dejarlo registrado. */
  precioDeCatalogo?: PrecioUnitario | undefined;
}>;

/** Un importe que reemplaza al de catálogo: texto decimal como el precio abierto y, además, mayor que cero (a $ 0 se vende por cortesía, no por acá). */
export function importeQueReemplaza(texto: string): Resultado<PrecioUnitario, "IMPORTE_INVALIDO"> {
  const importe = importeDePrecioAbierto(texto);
  return importe.ok && lineaEsACero(importe.valor) ? err("IMPORTE_INVALIDO") : importe;
}

/**
 * Qué precio lleva la línea. `precioCotizado` es el del catálogo (`null` si el producto está en precio abierto); `precioAbierto` es lo que
 * escribió quien vende (`undefined` si no escribió nada).
 */
export function decidirPrecioDeLaLinea(
  entrada: Readonly<{
    precioCotizado: PrecioUnitario | null;
    precioAbierto: string | undefined;
    importeCambiado?: string | undefined;
  }>,
): Resultado<PrecioDeLaLinea, ErrorDePrecioAbierto> {
  if (entrada.importeCambiado !== undefined) {
    // A $ 0 es una cortesía, no un producto con precio: tampoco se cambia.
    if (entrada.precioCotizado === null || lineaEsACero(entrada.precioCotizado)) {
      return err("PRODUCTO_SIN_PRECIO");
    }
    if (entrada.precioAbierto !== undefined) return err("PRECIO_ABIERTO_NO_PERMITIDO");
    const importe = importeQueReemplaza(entrada.importeCambiado);
    if (!importe.ok) return importe;
    return ok({
      origen: "ABIERTO",
      precioUnitario: importe.valor,
      precioDeCatalogo: entrada.precioCotizado,
    });
  }
  if (entrada.precioCotizado !== null) {
    return entrada.precioAbierto === undefined
      ? ok({ origen: "CATALOGO", precioUnitario: entrada.precioCotizado })
      : err("PRECIO_ABIERTO_NO_PERMITIDO");
  }
  if (entrada.precioAbierto === undefined) return err("PRODUCTO_SIN_PRECIO");
  const importe = importeDePrecioAbierto(entrada.precioAbierto);
  return importe.ok ? ok({ origen: "ABIERTO", precioUnitario: importe.valor }) : importe;
}
