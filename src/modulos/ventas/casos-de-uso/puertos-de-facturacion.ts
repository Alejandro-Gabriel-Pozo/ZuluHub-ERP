import type { ContextoOperativo } from "../../../contexto/contexto";
import type { Resultado } from "../../../primitivas/resultado/resultado";
import type { TipoDeOrigenDeFactura } from "../dominio/factura-de-ticket";

/**
 * El puerto que ventas declara para facturar un ticket (E1 §3.4): tipos PROPIOS de ventas, nada importado de fiscal. Quien lo implementa es la
 * composición, el único lugar donde se tocan los dos módulos: traduce estos tipos a los de fiscal y llama a sus cuerpos de transacción con la
 * MISMA `tx` (la `TxDeApp` ya compone los repositorios de los dos sobre la misma conexión), así la factura y el puntero son todo o nada. A
 * ARCA nunca se envía dentro de la transacción: fiscal solo encola el trabajo de validación.
 */

/** El receptor tal como lo manda la pantalla: ventas no lo interpreta, lo pasa a fiscal, que lo valida. */
export type ReceptorDeFactura = Readonly<Record<string, unknown>>;

/** Un renglón de la factura: cantidad y precio como texto decimal exacto (ADR-006). */
export type RenglonDeFactura = Readonly<{
  descripcion: string;
  cantidad: string;
  /** El símbolo que se imprime junto a la cantidad; `null` si no se imprime ninguno. */
  unidad: string | null;
  /** El código del producto al facturar (0203), para congelarlo en el renglón; `null` si el renglón no viene de un producto con código. */
  codigo: string | null;
  precioUnitario: string;
  alicuota: string;
}>;

export type EntradaDeFacturaDeTicket = Readonly<{
  origen: Readonly<{ tipo: TipoDeOrigenDeFactura; id: string }>;
  /** El id del comprobante: lo elige ventas y no cambia entre reintentos. */
  comprobanteId: string;
  puntoDeVentaId: string;
  /** La sucursal del ticket, leída de lo guardado (nunca del navegador). */
  sucursalId: string;
  receptor: ReceptorDeFactura;
  /** La condición de venta que eligió quien factura (DEC-FIS-045): ventas no la interpreta ni la deduce del cobro; la valida fiscal. */
  condicionDeVenta: readonly string[];
  renglones: readonly RenglonDeFactura[];
  /** El total del ejemplar vigente del ticket, es decir lo vendido (texto decimal; no lo cobrado: R-05 permite facturar antes de cobrar); el cálculo de fiscal tiene que igualarlo al centavo. */
  totalEsperado: string;
  /**
   * El período de servicio de TODO el ticket (0165; `periodoDeLaFactura`: el menor `desde`, el mayor `hasta` y el encuadre único de sus renglones), con las fechas como texto
   * civil `AAAA-MM-DD`; `null` si ningún renglón lo trae (el ticket de siempre). Ventas no sabe qué hace fiscal con él: es un dato opaco que la composición traduce.
   */
  periodoDeServicio: Readonly<{ desde: string; hasta: string; encuadre: string }> | null;
  /**
   * El ticket vende servicios (0426; `servicioDelTicket`): el día del servicio (`AAAA-MM-DD`) y si además lleva bienes. `null`: solo bienes.
   * El vencimiento de pago lo pone la composición al emitir.
   */
  servicioDelTicket: Readonly<{ fecha: string; incluyeProductos: boolean }> | null;
  /** El cliente al que se cargó la venta, si lo hay: es el que la factura propone. */
  clienteParteId: string | null;
  /** Quien factura confirmó sacar al cliente propuesto. */
  sinElClientePropuesto: boolean;
}>;

export type SalidaDeFactura = Readonly<{
  comprobanteId: string;
  estado: string;
  yaExistia: boolean;
  /** Salió sin el cliente que se proponía: su id, para la auditoría. */
  sinElClienteDe?: string;
}>;

export type VigenciaDeFactura = Readonly<{
  comprobanteId: string;
  vigente: boolean;
  motivoNoVigente: string | null;
  /** Vigente con notas de crédito autorizadas por una parte. */
  acreditadoEnParte?: true;
  /** Vigente, sin resto por acreditar y con notas en trámite en ARCA: cuánto es (texto decimal). */
  restoEnTramite?: string;
}>;

/** Un error de fiscal, ya traducido por la composición: ventas lo devuelve tal cual dentro de `FACTURACION_FALLIDA`. */
export type ErrorDelFacturador = string | Readonly<Record<string, unknown>>;

/**
 * `TxEscritura` es la transacción en la que se emite (la de ventas) y `TxLectura` la de la pregunta de vigencia (la de ventas, o la de lectura de
 * sus consultas): son parámetros para que este archivo no importe los contratos que lo usan (sería un ciclo).
 */
export type FacturadorDeTickets<TxEscritura = never, TxLectura = TxEscritura> = Readonly<{
  /** Lo más largo que fiscal admite en la descripción de un renglón: ventas recorta a esto, sin repetir el número. */
  largoMaximoDeLaDescripcion: number;
  emitirEnTx(
    tx: TxEscritura,
    contexto: ContextoOperativo,
    entrada: EntradaDeFacturaDeTicket,
  ): Promise<Resultado<SalidaDeFactura, ErrorDelFacturador>>;
  /** De los comprobantes de la empresa que están en `ids`: ¿cada uno sigue valiendo? Uno que no figura en la respuesta no existe o es de otra empresa. */
  vigenciaEnTx(
    tx: TxLectura,
    contexto: ContextoOperativo,
    ids: readonly string[],
  ): Promise<Resultado<readonly VigenciaDeFactura[], ErrorDelFacturador>>;
}>;
