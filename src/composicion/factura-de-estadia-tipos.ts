/** Lo que entra y lo que puede fallar al facturar una estadía (`factura-de-estadia.ts`). */

/** Las noches se eligen por fecha (la noche entera: alojamiento y lo que trae); los consumos, por su cargo. */
export type EntradaDeFacturaDeEstadia = Readonly<{
  facturacionId: string;
  estadiaId: string;
  sucursalId: string;
  puntoDeVentaId: string;
  receptor: Readonly<Record<string, unknown>>;
  condicionDeVenta: readonly string[];
  noches: readonly string[];
  consumos: readonly string[];
  /**
   * Qué señas ya facturadas descontar (por cobro). Sin indicarlo, todas, en el orden en que se cobraron y hasta donde alcance (decisión del dueño, acta A-108); quien factura lo puede cambiar.
   */
  senas?: readonly string[];
  /** El tipo que eligió quien factura para una noche (`AAAA-MM-DD` → nombre). */
  tiposElegidos?: Readonly<Record<string, string>>;
  /** Para ESTA factura: el nombre acortado a mano de un tipo (nombre completo → como sale). */
  nombresEnEstaFactura?: Readonly<Record<string, string>>;
  /** Quien factura confirmó sacar al cliente que se le proponía. */
  sinElClientePropuesto?: boolean;
  /** A cuenta de quién queda la factura (solo con «Cuenta Corriente»). */
  receptorParteId?: string;
  /** Cuánto queda a cuenta, solo cuando la estadía no tiene ningún cobro registrado (A-119 h); con cobros va el total y lo cobrado se descuenta solo. */
  importeACuenta?: string;
}>;

export type ErrorDeFacturaDeEstadia =
  | "IDENTIFICADOR_INVALIDO"
  | "CLAVE_REUTILIZADA"
  | "SELECCION_INVALIDA"
  | "ESTADIA_SIN_CUENTA"
  /** Alguna noche o consumo elegido no está pendiente: ya facturado, anulado o inexistente. */
  | "CARGOS_NO_PENDIENTES"
  | "CONSUMO_NO_COINCIDE"
  | "NOMBRE_DEL_TIPO_INVALIDO"
  | "SIN_NADA_QUE_FACTURAR"
  /** Hay una factura de seña que ARCA todavía no autorizó: descontarla sería arriesgar, y no descontarla cobraría el IVA dos veces. Se espera, o se elige no descontarla. */
  | "SENA_EN_TRAMITE"
  | "DATO_DE_FACTURA_INVALIDO"
  /** Los errores de fiscal, ventas, el guard y los renglones de alojamiento, tal cual. */
  | Readonly<Record<string, unknown>>
  | (string & {});
