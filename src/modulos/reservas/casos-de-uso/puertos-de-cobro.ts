import type { ContextoOperativo } from "../../../contexto/contexto";
import type { Importe, ImporteJson } from "../../../primitivas/dinero/importe";
import type { EmpresaId, PersonaId } from "../../../primitivas/identificadores/marca";
import type { Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";

/**
 * Lo que el cobro de una estadía necesita de afuera, con tipos propios. La plata entra por Caja y queda como seña en la cuenta del cliente: las dos cosas las hace la pieza de cuenta corriente,
 * que la composición enchufa acá, en la MISMA transacción. Reservas no escribe ni caja ni libro.
 */

/** El importe de un ingreso de Caja (lo que de verdad entró). Lo cumple el repositorio de movimientos de dinero. */
export type LecturaDeIngresos = Readonly<{
  obtener(empresa: EmpresaId, id: string): Promise<Readonly<{ importe: Importe }> | null>;
}>;

/** Un medio de pago del cobro, con los datos que ese medio pide (los valida Caja). */
export type MedioDelCobro = Readonly<{
  medioDePagoId: string;
  cuentaDeCobroId: string | null;
  importe: ImporteJson;
  datos?:
    | Readonly<{
        cupon?: string | undefined;
        ultimos4?: string | undefined;
        marcaDeTarjetaId?: string | undefined;
        cuotas?: number | undefined;
        dni?: string | undefined;
      }>
    | undefined;
}>;

export type SenaRegistrada = Readonly<{
  ingresoId: string;
  asientoId: string;
  sucursalId: string;
  total: Importe;
  yaExistia: boolean;
}>;

export interface SenaParaReservas<Tx, E> {
  /** Exige el permiso de Caja, registra el ingreso y deja la seña en la cuenta del cliente. Repetir con la misma clave devuelve lo hecho. */
  registrarEnTx(
    tx: Tx,
    contexto: ContextoOperativo,
    persona: PersonaId,
    entrada: Readonly<{
      clave: string;
      clienteId: string;
      cajaId: string;
      cobros: readonly MedioDelCobro[];
    }>,
  ): Promise<Resultado<SenaRegistrada, E>>;
  /** Vuelve a correr UNA vez lo que chocó con otro pedido igual hecho a la vez (el doble clic). */
  repetirSiOtroGano<T, F>(
    correr: () => Promise<Resultado<T, F | ErrorDePersistencia>>,
  ): Promise<Resultado<T, F | ErrorDePersistencia>>;
}

export interface AnulacionDeSenaParaReservas<Tx, E> {
  /**
   * Anula el ingreso de Caja de una seña y la seña en la cuenta del cliente, en la transacción de quien llama. Exige lo de Caja con los permisos REALES de la persona (quien llama ya exigió los
   * suyos). Repetir con la misma clave devuelve lo hecho.
   */
  anularEnTx(
    tx: Tx,
    contexto: ContextoOperativo,
    persona: PersonaId,
    entrada: Readonly<{ clave: string; ingresoId: string; motivo: string }>,
  ): Promise<Resultado<Readonly<{ yaExistia: boolean }>, E>>;
  /** Vuelve a correr UNA vez lo que chocó con otro pedido igual hecho a la vez (el doble clic). */
  repetirSiOtroGano<T, F>(
    correr: () => Promise<Resultado<T, F | ErrorDePersistencia>>,
  ): Promise<Resultado<T, F | ErrorDePersistencia>>;
}

export type DevolucionDeSena = Readonly<{
  movimientoDeDineroId: string;
  asientoId: string;
  /** Lo que todavía se puede devolver de ese ingreso, ya descontado este pedido. */
  quedaPorDevolver: ImporteJson;
  yaExistia: boolean;
}>;

export interface DevolucionDeSenaParaReservas<Tx, E> {
  /**
   * Saca la plata de la caja abierta y la asienta en la cuenta del cliente contra su seña, en la transacción de quien llama. Quien llama ya exigió los permisos y que la empresa opere.
   * Repetir con la misma clave devuelve lo hecho.
   */
  devolverEnTx(
    tx: Tx,
    contexto: ContextoOperativo,
    persona: PersonaId,
    entrada: Readonly<{
      clave: string;
      ingresoId: string;
      cajaId: string;
      medioDePagoId: string;
      cuentaDeCobroId: string | null;
      importe: ImporteJson;
      motivo: string;
      /** Los avisos de la caja que la persona ya confirmó. */
      confirmaciones?: readonly string[] | undefined;
    }>,
  ): Promise<Resultado<DevolucionDeSena, E>>;
  /** Traduce los choques de Caja y vuelve a correr UNA vez lo que chocó con otro pedido igual hecho a la vez. */
  repetirSiOtroGano<T, F>(
    correr: () => Promise<Resultado<T, F | ErrorDePersistencia>>,
  ): Promise<Resultado<T, F | E | ErrorDePersistencia>>;
  /** Los reintentos que pide la sesión de caja. */
  reintentos: number;
}

export interface RetencionDeSenaParaReservas<Tx, E> {
  /** Carga la penalidad en la cuenta del cliente, imputada a la seña, en la transacción de quien llama. Quien llama ya exigió los permisos. */
  retenerEnTx(
    tx: Tx,
    contexto: ContextoOperativo,
    entrada: Readonly<{ ingresoId: string; resolucionId: string; importe: Importe }>,
  ): Promise<Resultado<Readonly<{ asientoId: string }>, E>>;
  /** Anula ese cargo con su espejo: la seña vuelve a quedar libre. */
  anularEnTx(
    tx: Tx,
    contexto: ContextoOperativo,
    entrada: Readonly<{ asientoId: string; clave: string }>,
  ): Promise<Resultado<Readonly<{ asientoId: string }>, E>>;
  /** Vuelve a correr UNA vez lo que chocó con otro pedido igual hecho a la vez (el doble clic). */
  repetirSiOtroGano<T, F>(
    correr: () => Promise<Resultado<T, F | ErrorDePersistencia>>,
  ): Promise<Resultado<T, F | ErrorDePersistencia>>;
}
