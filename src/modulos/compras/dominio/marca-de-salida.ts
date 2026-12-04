import { fechaCivilDesdeTexto, sumarDiasCiviles } from "../../../primitivas/tiempo/fecha-civil";
import { huellaDeComando } from "./huella";

/**
 * La marca «Esa salida ya tiene factura» (Compras GS-MARCA; decisión del dueño del 03 y 04/12/2026, opción A): cuándo una salida de Caja es candidata a marcarse contra un gasto y la huella de cada pedido. Puro.
 * Una salida es CANDIDATA si cumple TODO: es una salida con rubro (gasto menor u otro), no está anulada, no tiene una marca vigente, su importe es IGUAL al total según la factura del gasto, la sucursal a la
 * que se imputa está entre las del gasto y su fecha de negocio cae a lo sumo `DIAS_DE_LA_VENTANA_DE_SALIDAS` días antes o después de la fecha del comprobante. La exactitud del importe y los ±15 días son SUPUESTOS
 * (costo de revertir bajo): son constantes de acá, una regla, un lugar. «Sin marca vigente» lo decide quien lee la base (acá no hay base).
 */
export const DIAS_DE_LA_VENTANA_DE_SALIDAS = 15;

/** Cuántas candidatas se ofrecen como máximo (más que eso no cabe en un aviso; con importe exacto y ±15 días no pasa de unas pocas). */
export const MAXIMO_DE_SALIDAS_OFRECIDAS = 20;

/** Lo que Compras sabe de una salida de Caja (el puerto `SalidasParaCompras`): el importe y la fecha como texto, sin nombres de terceros. */
export type SalidaParaMarcar = Readonly<{
  id: string;
  /** La sucursal a la que se imputa la salida (la imputada o, si no hay, la de la caja). */
  sucursalId: string;
  /** Texto decimal en pesos (`"5000.00"`). */
  importe: string;
  /** `AAAA-MM-DD`: la fecha de negocio de su sesión de caja. */
  fechaNegocio: string;
  categoria: string;
  rubroId: string | null;
  motivo: string;
  anulada: boolean;
}>;

/** Lo que cuenta del gasto para decidir si una salida le corresponde. */
export type GastoParaMarcar = Readonly<{
  /** Texto decimal en pesos: el total según la factura. */
  totalSegunFactura: string;
  /** `AAAA-MM-DD`: la fecha del comprobante (o, si no se guardó, la de negocio). */
  fecha: string;
  /** Las sucursales de su imputación vigente (sin la fila «sin sucursal»). */
  sucursalIds: readonly string[];
}>;

const CATEGORIAS_CON_RUBRO = ["GASTO_MENOR", "OTRO"] as const;

/** ¿La fecha de la salida cae dentro de la ventana alrededor de la del gasto? Dos fechas que no son `AAAA-MM-DD` válidas no coinciden (cierra). */
export function fechaDentroDeLaVentana(fechaDelGasto: string, fechaDeLaSalida: string): boolean {
  const gasto = fechaCivilDesdeTexto(fechaDelGasto);
  const salida = fechaCivilDesdeTexto(fechaDeLaSalida);
  if (!gasto.ok || !salida.ok) return false;
  const desde = sumarDiasCiviles(gasto.valor, -DIAS_DE_LA_VENTANA_DE_SALIDAS);
  const hasta = sumarDiasCiviles(gasto.valor, DIAS_DE_LA_VENTANA_DE_SALIDAS);
  if (!desde.ok || !hasta.ok) return false;
  return salida.valor >= desde.valor && salida.valor <= hasta.valor;
}

/** Si la salida cumple lo que se pide a una candidata, SIN mirar la marca vigente (eso lo lee la base). Una regla: la usan la lista de candidatas y el alta de la marca. */
export function salidaCumpleParaElGasto(salida: SalidaParaMarcar, gasto: GastoParaMarcar): boolean {
  return (
    salida.rubroId !== null &&
    (CATEGORIAS_CON_RUBRO as readonly string[]).includes(salida.categoria) &&
    !salida.anulada &&
    salida.importe === gasto.totalSegunFactura &&
    gasto.sucursalIds.includes(salida.sucursalId) &&
    fechaDentroDeLaVentana(gasto.fecha, salida.fechaNegocio)
  );
}

/** La huella de marcar una salida: la salida, el gasto y el motivo (otro contenido con la misma clave es `CLAVE_REUTILIZADA`). */
export function huellaDeLaMarca(salidaId: string, comprobanteId: string, motivo: string): string {
  return huellaDeComando("marcar_salida_con_gasto", [salidaId, comprobanteId, motivo], []);
}

/** La huella de anular una marca: la marca y el motivo. */
export function huellaDeLaAnulacionDeLaMarca(marcaId: string, motivo: string): string {
  return huellaDeComando("anular_marca_de_salida", [marcaId, motivo], []);
}
