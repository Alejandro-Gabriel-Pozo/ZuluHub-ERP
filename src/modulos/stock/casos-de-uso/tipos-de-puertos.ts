import type { ClaveAccion } from "../../../capacidades/modulos/catalogo";
import type { FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import { type AvisoDeExplosion } from "../dominio/explosion";
import type { TxDeStock } from "./contrato";
import type { DetalleDeNegativo } from "./errores";
import { type RenglonPedido } from "./movimientos-comun";

/**
 * Los puertos de venta de stock (E5 §3.3): lo que ventas (y compras) llaman en SU transacción. Ninguno tiene acción propia: la autorización la
 * puso quien llama y se guarda en `movimiento.accion`. Lo que recibe cada uno viene de otro módulo, así que se vuelve a comprobar su forma (lista
 * de permitidos) y nunca se supone. Acá vive la lógica; `puertos.ts` (raíz del módulo) declara los contratos y arma los objetos.
 */

/** Lo que leen la explosión y las lecturas de venta: los repositorios de stock y el lector del catálogo, sobre la misma transacción. */
export type TxDeLecturaDeStock = Pick<
  TxDeStock,
  | "articulosDeStock"
  | "composicionesDeStock"
  | "productosParaStock"
  | "depositos"
  | "movimientosDeStock"
  // E6: lo disponible de un artículo con control de lote (la regla de los lotes y la jornada de la sucursal).
  | "lotesDeStock"
  | "sucursales"
  | "costosDeStock"
>;

/** Un sello para los orígenes que acepta cada puerto: el ejemplar de un ticket (ventas) y la recepción (compras). */
export type OrigenDeVenta = Readonly<{ tipo: "EJEMPLAR_DE_TICKET"; id: string }>;
export type OrigenDeRecepcion = Readonly<{ tipo: "RECEPCION"; id: string }>;
export type OrigenDeDevolucion = Readonly<{ tipo: "DEVOLUCION_A_PROVEEDOR"; id: string }>;
export type OrigenDeCorreccionDeRecepcion = Readonly<{
  tipo: "CORRECCION_DE_RECEPCION";
  id: string;
}>;

export type OpcionVendida = Readonly<{ versionDeOpcionId: string }>;

/** Una línea del ticket tal como la sella ventas: producto, cantidad exacta en la unidad de venta, variante elegida y opciones, con su versión. */
export type RenglonDeVenta = Readonly<{
  /** La posición de la línea en el ticket (entero desde 1, sin repetir): a ella se refieren las excepciones. */
  posicion: number;
  /** `<línea de la cuenta>:<unidad>`: acompaña a lo que no se pueda descontar, para volver a calcularlo (no interviene en la salida). */
  renglon?: string | undefined;
  productoId: string;
  /** Texto decimal exacto (hasta 4 decimales), en `unidadDeVentaId`. */
  cantidad: string;
  unidadDeVentaId: string;
  /** La versión de la opción de la variante de tamaño que se eligió (de ella sale el factor de tamaño). */
  varianteVersionDeOpcionId?: string | undefined;
  opciones: readonly OpcionVendida[];
}>;

export type EntradaDeSalidaPorVenta = Readonly<{
  origen: OrigenDeVenta;
  /** El ejemplar donde se juntan los avisos de la venta cuando el origen no es él (la salida aparte de un plato compartido). */
  ejemplarDeLaVenta?: string | undefined;
  /** La acción de permiso con que el llamador autorizó la venta (se guarda en el libro). */
  accion: ClaveAccion;
  depositoId: string;
  /** El `ahora` del ticket. */
  hechoEn: Date;
  /** La jornada del TICKET (la fija ventas): stock nunca la deriva de `hechoEn`. */
  fechaDeNegocio: FechaCivil;
  renglones: readonly RenglonDeVenta[];
  /** Al descontar un pendiente: si algo no se puede calcular, falla con ese motivo en vez de anotarlo de nuevo (todo o nada). */
  exigirTodo?: boolean | undefined;
  /** `["stock.existencia_negativa"]` cuando la persona confirmó que va a quedar en negativo (nivel `AVISAR`). */
  confirmaciones?: readonly string[] | undefined;
}>;

/** La salida de lo anulado que se perdió: como la de una venta, con la anulación como origen. */
export type EntradaDeSalidaPorPerdida = Omit<EntradaDeSalidaPorVenta, "origen" | "fechaDeNegocio"> &
  Readonly<{ origen: Readonly<{ tipo: "ANULACION_DE_ITEM"; id: string }> }>;

/** Algo que el llamador debería saber y que no impide la venta. */
export type AvisoDeSalidaPorVenta =
  AvisoDeExplosion | (Readonly<{ tipo: "EXISTENCIA_NEGATIVA" }> & DetalleDeNegativo);

export type SalidaDeSalidaPorVenta = Readonly<{
  /** `null` si ninguna línea descuenta (todas sin receta o sin control): no se escribió ningún movimiento. */
  movimientoId: string | null;
  /** `true`: ya había una salida de ese ejemplar (el primer hecho manda): no se escribió ni se auditó nada. */
  yaExistia: boolean;
  /** La venta pasa igual (D140): la línea de un `VENDIBLE` sin receta no descuenta. */
  excepciones: readonly Readonly<{ posicion: number; tipo: "FALTA_RECETA" }>[];
  avisos: readonly AvisoDeSalidaPorVenta[];
}>;

export type EntradaDeReversionPorOrigen = Readonly<{
  origen: OrigenDeVenta;
  accion: ClaveAccion;
  /** Por qué se revierte: obligatorio (queda en el libro). */
  detalle: string;
}>;
export type SalidaDeReversionPorOrigen = Readonly<{
  /** `null` si ese ejemplar nunca tuvo salida. */
  anulacionId: string | null;
  habiaSalida: boolean;
  /** `true`: la salida ya estaba revertida (una sola anulación por movimiento). */
  yaExistia: boolean;
}>;

export type ControlDeUnProducto = Readonly<{ controla: boolean; faltaReceta: boolean }>;
export type ExistenciaDeProducto = Readonly<{
  productoId: string;
  /** Texto decimal exacto en la unidad de stock; negativa si el control lo permitió. */
  existencia: string;
  unidadId: string;
}>;

export type RenglonDeEntradaPorOrigen = RenglonPedido;
export type EntradaDeEntradaPorOrigen = Readonly<{
  /** UUID del pedido (idempotencia secundaria: la identidad es el origen). */
  clave: string;
  origen: OrigenDeRecepcion;
  accion: ClaveAccion;
  depositoId: string;
  motivo: "COMPRA";
  hechoEn?: Date | undefined;
  renglones: readonly RenglonDeEntradaPorOrigen[];
}>;
export type SalidaDeEntradaPorOrigen = Readonly<{ movimientoId: string; yaExistia: boolean }>;

export type EntradaDeSalidaPorOrigen = Readonly<{
  /** UUID del pedido (idempotencia secundaria: la identidad es el origen). */
  clave: string;
  origen: OrigenDeDevolucion;
  accion: ClaveAccion;
  /** El depósito de donde sale: de cualquier uso (también cuarentena y rechazo, que es de donde suele salir lo que se devuelve). */
  depositoId: string;
  motivo: "DEVOLUCION_A_PROVEEDOR";
  hechoEn?: Date | undefined;
  renglones: readonly RenglonPedido[];
  /** `["stock.existencia_negativa"]` cuando quien devuelve confirmó que va a quedar en negativo (nivel `AVISAR`). */
  confirmaciones?: readonly string[] | undefined;
}>;
export type SalidaDeSalidaPorOrigen = Readonly<{
  movimientoId: string;
  /** `true`: esa devolución ya tenía su salida (el primer hecho manda): no se escribió ni se auditó nada. */
  yaExistia: boolean;
  /** Los saldos que quedaron en negativo porque el control lo permitió o quien devuelve lo confirmó. */
  excepciones: readonly DetalleDeNegativo[];
  /** Los renglones del movimiento, para que quien devuelve los enlace con sus líneas. */
  renglones: readonly Readonly<{ numero: number; depositoId: string; articuloId: string }>[];
}>;
/** La corrección de lo recibido de una recepción separada (E9 N3): una entrada (recibieron más) o una salida (recibieron menos) por corrección, por el puerto de compras. */
export type EntradaDeCorreccionDeRecepcion = Readonly<{
  /** UUID del pedido (idempotencia secundaria: la identidad es el origen, la corrección). */
  clave: string;
  origen: OrigenDeCorreccionDeRecepcion;
  accion: ClaveAccion;
  /** El depósito donde entró lo recibido (de uso normal): la diferencia entra o sale ahí. */
  depositoId: string;
  sentido: "ENTRADA" | "SALIDA";
  hechoEn?: Date | undefined;
  /** Un renglón con la diferencia; en la entrada puede declarar el costo de la línea. */
  renglones: readonly RenglonPedido[];
  /** `["stock.existencia_negativa"]` cuando quien corrige confirmó que la salida va a dejar la existencia en negativo (nivel `AVISAR`). */
  confirmaciones?: readonly string[] | undefined;
}>;
export type SalidaDeCorreccionDeRecepcion = Readonly<{
  movimientoId: string;
  /** `true`: esa corrección ya tenía su movimiento (el primer hecho manda): no se escribió ni se auditó nada. */
  yaExistia: boolean;
  excepciones: readonly DetalleDeNegativo[];
}>;
export type EntradaDeAnulacionPorOrigen = Readonly<{
  origen: OrigenDeDevolucion;
  accion: ClaveAccion;
  /** Por qué se anula: obligatorio (queda en el libro). */
  detalle: string;
}>;
export type SalidaDeAnulacionPorOrigen = Readonly<{
  /** `null` si esa devolución nunca tuvo salida. */
  anulacionId: string | null;
  habiaSalida: boolean;
  /** `true`: la salida ya estaba anulada (una sola anulación por movimiento). */
  yaExistia: boolean;
}>;
