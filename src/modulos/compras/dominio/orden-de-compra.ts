import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import {
  leerCantidad,
  leerCantidadPositiva,
  leerPrecioPositivo,
  textoDeCantidad,
  textoDePrecio,
} from "./decimal";
import { esFechaCivil } from "./factura";
import { huellaDeComando } from "./huella";
import { esUuid } from "./identificadores";
import { MAXIMO_DE_RENGLONES_DE_UNA_COMPRA } from "./registrar-compra";

/**
 * La orden de compra al proveedor (N4, E9 §3.8; D127): BORRADOR → PEDIDA → CERRADA | ANULADA. Las cantidades van en la UNIDAD BASE del producto y los precios por unidad
 * base, como la factura de N3 (decisión de 0066: no hay conversión entre lo pedido y lo recibido). Pura: sin reloj ni azar.
 */
export const ESTADOS_DE_ORDEN = ["BORRADOR", "PEDIDA", "CERRADA", "ANULADA"] as const;
export type EstadoDeOrden = (typeof ESTADOS_DE_ORDEN)[number];

export type LineaDeOrdenPedida = Readonly<{
  productoId: string;
  /** Texto decimal de hasta 4 decimales, mayor que cero, en la unidad base del producto. */
  cantidad: string;
  /** Por unidad base, texto decimal de hasta 6 decimales, o `null` si la orden no lo lleva («sin precio», nunca cero inventado). */
  precio: string | null;
}>;

export type OrdenPedida = Readonly<{
  proveedorId: string;
  sucursalId: string | null;
  /** Fecha civil `YYYY-MM-DD` o `null`. */
  entrega: string | null;
  lineas: readonly LineaDeOrdenPedida[];
}>;

export type ErrorDeOrden = "IDENTIFICADOR_INVALIDO" | "RENGLONES_INVALIDOS" | "FECHA_INVALIDA";

const comoRegistro = (valor: unknown): Record<string, unknown> =>
  // Stryker disable next-line ConditionalExpression: un texto o un número como «registro» no tiene ninguno de los campos y cae en la misma validación de abajo
  typeof valor === "object" && valor !== null && !Array.isArray(valor)
    ? (valor as Record<string, unknown>)
    : {};

/** Lee una línea: producto (id), cantidad positiva y precio opcional; cualquier otra forma es `null`. Los textos salen en forma canónica. */
function leerLinea(valor: unknown): LineaDeOrdenPedida | null {
  const l = comoRegistro(valor);
  const productoId = l["productoId"];
  const cantidad = typeof l["cantidad"] === "string" ? leerCantidadPositiva(l["cantidad"]) : null;
  const precioCrudo = l["precio"] ?? null;
  const precio = typeof precioCrudo === "string" ? leerPrecioPositivo(precioCrudo) : null;
  // `esUuid` compara con una expresión regular: lo que no es un texto no pasa, sin mirar el tipo antes.
  if (!esUuid(productoId as string) || cantidad === null) return null;
  if (precioCrudo !== null && precio === null) return null;
  return {
    productoId: productoId as string,
    cantidad: textoDeCantidad(cantidad),
    precio: precio === null ? null : textoDePrecio(precio),
  };
}

/**
 * Lee lo que la persona pide: proveedor y sucursal (ids), entrega opcional (fecha civil) y una lista de líneas (no vacía, con tope, sin repetir producto: dos líneas del
 * mismo producto serían una sola con otra cantidad). Que el proveedor, la sucursal y los productos existan y sean de la empresa lo comprueba el caso de uso con lo guardado.
 */
export function leerOrden(valor: unknown): Resultado<OrdenPedida, ErrorDeOrden> {
  const o = comoRegistro(valor);
  const proveedorId = o["proveedorId"];
  const sucursalId = o["sucursalId"] ?? null;
  const entrega = o["entrega"] ?? null;
  if (!esUuid(proveedorId as string)) return err("IDENTIFICADOR_INVALIDO");
  if (sucursalId !== null && !esUuid(sucursalId as string)) {
    return err("IDENTIFICADOR_INVALIDO");
  }
  if (entrega !== null && !esFechaCivil(entrega)) return err("FECHA_INVALIDA");
  const crudas = o["lineas"];
  if (
    !Array.isArray(crudas) ||
    crudas.length === 0 ||
    crudas.length > MAXIMO_DE_RENGLONES_DE_UNA_COMPRA
  ) {
    return err("RENGLONES_INVALIDOS");
  }
  const lineas: LineaDeOrdenPedida[] = [];
  const vistos = new Set<string>();
  for (const cruda of crudas as readonly unknown[]) {
    const linea = leerLinea(cruda);
    if (linea === null || vistos.has(linea.productoId)) return err("RENGLONES_INVALIDOS");
    vistos.add(linea.productoId);
    lineas.push(linea);
  }
  return ok({
    proveedorId: proveedorId as string,
    sucursalId: sucursalId as string | null,
    entrega,
    lineas,
  });
}

/** La huella del pedido de crear la orden: todo el contenido; las líneas se ordenan antes de hashear (las mismas líneas en otro orden son el mismo pedido). */
export function huellaDeLaOrden(orden: OrdenPedida): string {
  return huellaDeComando(
    "crear_orden_de_compra",
    [orden.proveedorId, orden.sucursalId, orden.entrega],
    orden.lineas.map((l) => [l.productoId, l.cantidad, l.precio]),
  );
}

/**
 * Cuánto de lo pedido llegó: se CALCULA con lo recibido, nunca se guarda (CYN 127, E9 S-12). `SIN_RECIBIR` si ninguna línea viva recibió algo, `RECIBIDA` si todas llegaron a lo pedido
 * (o más), `RECIBIDA_PARCIAL` en el medio. Las líneas retiradas no cuentan; una orden sin líneas vivas o un dato ilegible no se da por recibida (cae a `SIN_RECIBIR`).
 */
export type CoberturaDeOrden = "SIN_RECIBIR" | "RECIBIDA_PARCIAL" | "RECIBIDA";

export function coberturaDeLaOrden(
  lineas: readonly Readonly<{
    cantidadPedida: string;
    /** `null` si la línea no tiene saldo (la orden sigue en borrador). */
    cantidadRecibida: string | null;
    retirada: boolean;
  }>[],
): CoberturaDeOrden {
  const vivas = lineas.filter((l) => !l.retirada);
  if (vivas.length === 0) return "SIN_RECIBIR";
  let algoRecibido = false;
  let todoRecibido = true;
  for (const l of vivas) {
    const pedida = leerCantidad(l.cantidadPedida);
    const recibida = l.cantidadRecibida === null ? 0n : leerCantidad(l.cantidadRecibida);
    if (pedida === null || recibida === null) return "SIN_RECIBIR";
    if (recibida > 0n) algoRecibido = true;
    if (recibida < pedida) todoRecibido = false;
  }
  if (!algoRecibido) return "SIN_RECIBIR";
  return todoRecibido ? "RECIBIDA" : "RECIBIDA_PARCIAL";
}

/**
 * Lo que falta recibir de una línea: lo pedido menos lo recibido, en texto decimal sin ceros de más («6», «2.5»); `"0"` si ya llegó todo o más (nunca negativo) y `null` si un dato es ilegible.
 * Sin saldo (`null`: la orden sigue en borrador) falta todo lo pedido.
 */
export function cantidadPendiente(
  cantidadPedida: string,
  cantidadRecibida: string | null,
): string | null {
  const pedida = leerCantidad(cantidadPedida);
  const recibida = cantidadRecibida === null ? 0n : leerCantidad(cantidadRecibida);
  if (pedida === null || recibida === null) return null;
  const falta = pedida > recibida ? pedida - recibida : 0n;
  const texto = textoDeCantidad(falta);
  return texto.includes(".") ? texto.replace(/0+$/, "").replace(/\.$/, "") : texto;
}

/** «Esta línea recibida es contra esta línea de la orden» (N4-2): la línea de la recepción (por posición), la orden y la línea de la orden. */
export type VinculoDeOrden = Readonly<{
  linea: number;
  ordenId: string;
  lineaDeOrden: number;
  /** La confirmación explícita de pasarse de lo pedido cuando el control está en AVISAR. */
  confirmoExceso: boolean;
}>;

export type ErrorDeVinculo = "VINCULO_INVALIDO" | "LINEA_NO_ENCONTRADA" | "LINEA_REPETIDA";

/**
 * Lee los vínculos de una recepción con la orden: una lista (con tope) donde cada línea recibida (1 a `lineasDeLaRecepcion`) apunta como mucho a UNA línea de una orden.
 * Que la orden exista, esté pedida, sea del mismo proveedor y producto lo comprueba la base al guardar.
 */
export function leerVinculos(
  valor: unknown,
  lineasDeLaRecepcion: number,
): Resultado<readonly VinculoDeOrden[], ErrorDeVinculo> {
  if (!Array.isArray(valor) || valor.length > MAXIMO_DE_RENGLONES_DE_UNA_COMPRA) {
    return err("VINCULO_INVALIDO");
  }
  const vistas = new Set<number>();
  const vinculos: VinculoDeOrden[] = [];
  for (const crudo of valor as readonly unknown[]) {
    const v = comoRegistro(crudo);
    const confirmo = v["confirmoExceso"] ?? false;
    if (
      !Number.isInteger(v["linea"]) ||
      !Number.isInteger(v["lineaDeOrden"]) ||
      (v["lineaDeOrden"] as number) < 1 ||
      !esUuid(v["ordenId"] as string) ||
      typeof confirmo !== "boolean"
    ) {
      return err("VINCULO_INVALIDO");
    }
    const linea = v["linea"] as number;
    if (linea < 1 || linea > lineasDeLaRecepcion) return err("LINEA_NO_ENCONTRADA");
    if (vistas.has(linea)) return err("LINEA_REPETIDA");
    vistas.add(linea);
    vinculos.push({
      linea,
      ordenId: v["ordenId"] as string,
      lineaDeOrden: v["lineaDeOrden"] as number,
      confirmoExceso: confirmo,
    });
  }
  return ok(vinculos);
}
