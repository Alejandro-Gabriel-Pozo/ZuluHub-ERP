import type { AvisoDeEfectivoNegativo } from "./saldo-bajo-cero";
import type { ContextoOperativo } from "../../../contexto/contexto";
import type { ImporteJson } from "../../../primitivas/dinero/importe";
import type { Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDeJornadaNoAbierta } from "../../cierre/publico";
import type { TxDeCaja } from "../casos-de-uso/contrato";
import type { ErrorDeAnulacion } from "../dominio/anulacion";
import type { ErrorDeImporte } from "../dominio/importes";
import type { ErrorDeEgresoDeEfectivo } from "../dominio/movimiento";
import type { ErrorAlTomarLaSesion } from "./sesion-para-mover";
import type { ErrorDeSesionParaCobrar } from "../dominio/cobrar";
import type { ErrorDeParDeCobro } from "../dominio/medios";
import type { TipoDeMedio } from "../estados";

/**
 * El puerto de egreso de efectivo de caja para compras (E9 T10b, D-E9-7): al pagar una factura en efectivo, la plata sale de la caja abierta en la
 * MISMA transacción del pago. Corre en la transacción de quien llama y NO autoriza (el permiso es el de la acción de compras que paga); caja aplica sus
 * invariantes y su aislamiento por empresa. Nunca se expone al cliente. Como el cobro, solo corre en una transacción serializable.
 */
export type OrigenDeEgreso = Readonly<{
  tipo: "PAGO_A_PROVEEDOR" | "SALIDA_DE_DINERO" | "CAJA_FUERTE";
  id: string;
}>;

/** El medio por el que sale la plata cuando NO es el efectivo de siempre (la salida de dinero de caja): el par medio y cuenta de cobro, validado como el de un cobro. */
export type MedioDelEgreso = Readonly<{
  medioDePagoId: string;
  cuentaDeCobroId: string | null;
  /** Los tipos de medio que admite quien llama (por ejemplo, según la categoría de la salida): otro tipo es `MEDIO_NO_ADMITIDO`. Ausente: cualquiera. */
  tiposAdmitidos?: readonly TipoDeMedio[] | undefined;
}>;

export type EntradaDeEgresoPorOrigen = Readonly<{
  cajaId: string;
  /** La sucursal en la que se espera la caja: una caja de otra sucursal se rechaza. */
  sucursalId: string;
  origen: OrigenDeEgreso;
  /** El monto en positivo y ARS: el egreso se guarda con signo negativo. En efectivo, salvo que venga `medio`. */
  importe: ImporteJson;
  /** Ausente: efectivo, como siempre (compras). Presente: ese medio (y cuenta), que tiene que estar activo y ser de la empresa. */
  medio?: MedioDelEgreso | undefined;
  /** Lo escribe quien paga (la pantalla): caja no inventa textos. */
  motivo: string;
  /**
   * C10: presente = si la caja quedaría bajo cero, rige el control `caja.efectivo_negativo` (avisa y deja seguir con la confirmación). Ausente = se bloquea (lo de siempre).
   * No entra en la huella de idempotencia.
   */
  confirmaciones?: readonly string[] | undefined;
}>;

export type SalidaDeEgresoPorOrigen = Readonly<{
  movimientoId: string;
  sesionId: string;
  /** `true`: ya se había registrado con este origen; no se escribió nada. */
  yaExistia: boolean;
  /** El tipo del medio por el que salió. En una repetición (`yaExistia`) es `null`: no se vuelve a leer. */
  medioTipo: TipoDeMedio | null;
}>;

export type ErrorAlEgresar =
  | ErrorDeImporte
  | ErrorDeParDeCobro
  | "MEDIO_NO_ADMITIDO"
  | ErrorDeSesionParaCobrar
  | ErrorDeJornadaNoAbierta
  | "MOTIVO_INVALIDO"
  | "CLAVE_REUTILIZADA"
  | ErrorDeEgresoDeEfectivo
  | AvisoDeEfectivoNegativo
  | "CAJA_NO_ENCONTRADA"
  | "CAJA_INACTIVA"
  | "CAJA_DE_OTRA_SUCURSAL"
  | "SIN_PERMISO";

export type EntradaDeAnularEgresoPorOrigen = Readonly<{ origen: OrigenDeEgreso; motivo: string }>;

export type SalidaDeAnularEgresoPorOrigen = Readonly<{
  /** `null`: el origen no tenía egreso de caja (el pago se hizo sin sacar de la caja): no hay nada que anular. */
  anulacionId: string | null;
}>;

export type ErrorAlAnularEgreso = ErrorDeAnulacion | "SIN_PERMISO";

/**
 * El espejo de entrada del egreso (PR-CAJ-5): una plata que ENTRA a la caja abierta desde otro módulo, en la transacción de quien llama y sin autorizar (el permiso es el de la acción de
 * compras). Orígenes: el reintegro del proveedor en efectivo, lo sacado de la caja fuerte y la anulación de un pago a proveedor cuyo egreso quedó en una caja ya cerrada (`id` = el del PAGO;
 * dueño, 29/12/2026, A-116). El tipo es propio: no se mezcla con `OrigenDeEgreso`.
 */
export type OrigenDeIngreso = Readonly<{
  tipo: "REINTEGRO_DE_PROVEEDOR" | "CAJA_FUERTE" | "ANULACION_DE_PAGO_A_PROVEEDOR";
  id: string;
}>;

export type EntradaDeIngresoPorOrigen = Readonly<{
  cajaId: string;
  /** La sucursal en la que se espera la caja: una caja de otra sucursal se rechaza. */
  sucursalId: string;
  origen: OrigenDeIngreso;
  /** El monto en positivo y ARS. Siempre efectivo y sin cuenta. */
  importe: ImporteJson;
  /** Lo escribe quien registra el reintegro: caja no inventa textos. */
  motivo: string;
}>;

export type SalidaDeIngresoPorOrigen = Readonly<{
  movimientoId: string;
  sesionId: string;
  /** `true`: ya se había registrado con este origen; no se escribió nada. */
  yaExistia: boolean;
}>;

/** Solo de `ANULACION_DE_PAGO_A_PROVEEDOR`: lo que se devuelve sale del egreso que caja ya tiene, no de lo que diga quien llama. */
export type ErrorDeLaAnulacionDePago =
  /** El pago no sacó efectivo de ninguna caja: no hay nada que devolver. */
  | "PAGO_SIN_EGRESO_DE_CAJA"
  /** La sesión del egreso sigue abierta: se anula ahí (`anularEgresoEnTx`), no con un ingreso nuevo. */
  | "EGRESO_DE_CAJA_SE_PUEDE_ANULAR"
  /** El egreso ya se anuló: la plata ya volvió. */
  | "EGRESO_DE_CAJA_YA_ANULADO"
  /** La sucursal o el importe no son los del egreso, o no salió en efectivo. */
  | "INGRESO_NO_COINCIDE_CON_EL_EGRESO";

export type ErrorAlIngresar =
  | ErrorDeImporte
  | ErrorAlTomarLaSesion
  | ErrorDeLaAnulacionDePago
  | "MOTIVO_INVALIDO"
  | "CLAVE_REUTILIZADA"
  | "SIN_PERMISO";

export type EntradaDeAnularIngresoPorOrigen = Readonly<{ origen: OrigenDeIngreso; motivo: string }>;

export type SalidaDeAnularIngresoPorOrigen = Readonly<{
  /** `null`: el origen no tenía ingreso de caja (el reintegro no fue en efectivo): no hay nada que anular. */
  anulacionId: string | null;
}>;

export type ErrorAlAnularIngreso = ErrorDeAnulacion | ErrorDeEgresoDeEfectivo | "SIN_PERMISO";

/** Lo único que lee Compras de las salidas con rubro (GS-MARCA): el repositorio de los actos de dinero de la transacción de quien llama. */
export type TxParaLeerSalidas = Pick<TxDeCaja, "movimientosDeDinero">;

export type CajaParaCompras = Readonly<{
  registrarEgresoEnTx(
    tx: TxDeCaja,
    contexto: ContextoOperativo,
    entrada: EntradaDeEgresoPorOrigen,
  ): Promise<Resultado<SalidaDeEgresoPorOrigen, ErrorAlEgresar>>;
  anularEgresoEnTx(
    tx: TxDeCaja,
    contexto: ContextoOperativo,
    entrada: EntradaDeAnularEgresoPorOrigen,
  ): Promise<Resultado<SalidaDeAnularEgresoPorOrigen, ErrorAlAnularEgreso>>;
  /** La plata que ENTRA a la caja abierta por un origen de otro módulo (el reintegro del proveedor en efectivo), una sola vez por origen. */
  registrarIngresoEnTx(
    tx: TxDeCaja,
    contexto: ContextoOperativo,
    entrada: EntradaDeIngresoPorOrigen,
  ): Promise<Resultado<SalidaDeIngresoPorOrigen, ErrorAlIngresar>>;
  /** Deshace ese ingreso con un registro nuevo: solo con la misma sesión abierta y sin dejar el efectivo por debajo de cero. */
  anularIngresoEnTx(
    tx: TxDeCaja,
    contexto: ContextoOperativo,
    entrada: EntradaDeAnularIngresoPorOrigen,
  ): Promise<Resultado<SalidaDeAnularIngresoPorOrigen, ErrorAlAnularIngreso>>;
  /** Las salidas con rubro no anuladas candidatas a marcarse contra un gasto (ver `salidasConRubroParaMarcar` del repositorio). Solo lectura, sin guard: autoriza Compras con su acción. */
  salidasConRubroParaMarcar(
    tx: TxParaLeerSalidas,
    contexto: ContextoOperativo,
    filtro: Parameters<TxParaLeerSalidas["movimientosDeDinero"]["salidasConRubroParaMarcar"]>[1],
  ): ReturnType<TxParaLeerSalidas["movimientosDeDinero"]["salidasConRubroParaMarcar"]>;
  /** Una salida con rubro por su id, anulada o no (`null` si no existe en la empresa). Solo lectura. */
  salidaConRubro(
    tx: TxParaLeerSalidas,
    contexto: ContextoOperativo,
    entrada: Readonly<{ salidaId: string }>,
  ): ReturnType<TxParaLeerSalidas["movimientosDeDinero"]["salidaConRubro"]>;
  /** Las salidas de gasto menor y «otro» no anuladas de las jornadas entre dos fechas (GS-4, informe de gasto). Solo lectura. */
  salidasDeGastoDelPeriodo(
    tx: TxParaLeerSalidas,
    contexto: ContextoOperativo,
    filtro: Parameters<TxParaLeerSalidas["movimientosDeDinero"]["salidasDeGastoDelPeriodo"]>[1],
  ): ReturnType<TxParaLeerSalidas["movimientosDeDinero"]["salidasDeGastoDelPeriodo"]>;
}>;
