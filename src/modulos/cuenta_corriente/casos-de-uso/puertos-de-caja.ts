import type { ContextoOperativo } from "../../../contexto/contexto";
import type { Importe, ImporteJson } from "../../../primitivas/dinero/importe";
import type { PersonaId } from "../../../primitivas/identificadores/marca";
import type { Resultado } from "../../../primitivas/resultado/resultado";

/**
 * Lo que la cobranza a cuenta del cliente (T1b, DEC-CCL-011) necesita de Caja, con tipos propios: registrar el ingreso de dinero y, al anular la cobranza, anularlo. La implementa la composición
 * (el único lugar donde se tocan los módulos, como `CajaParaCompras`) con `registrarIngresoDeDineroEnTx` y `anularIngresoDeDineroEnTx` de Caja, en la MISMA transacción y SIN autorizar: autoriza
 * el caso de uso de este módulo (su acción y la de Caja) antes de llamar.
 */
export type CobroDeLaCobranza = Readonly<{
  medioDePagoId: string;
  cuentaDeCobroId: string | null;
  importe: ImporteJson;
  /** Los datos que pide el medio (cupón, últimos 4, marca, cuotas, DNI): los valida Caja con las reglas de siempre. */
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

/** Los motivos de Caja que la cobranza distingue; el resto es `INGRESO_RECHAZADO` (el genérico). */
export type CodigoDeCajaParaCuentaCorriente =
  | "CAJA_NO_ENCONTRADA"
  | "SUCURSAL_FUERA_DE_ALCANCE"
  | "SIN_SESION_ABIERTA"
  | "CAJA_EN_CIERRE"
  | "JORNADA_DE_CAJA_NO_ABIERTA"
  | "CAJA_SIN_EFECTIVO_SUFICIENTE"
  | "COBRO_CON_FACTURA_VINCULADA"
  | "IMPORTE_INVALIDO"
  | "MOTIVO_INVALIDO"
  | "CLAVE_REUTILIZADA"
  | "INGRESO_RECHAZADO";

export interface CajaParaCuentaCorriente<Tx> {
  /** El ingreso de dinero de la cobranza (uno o varios medios). Idempotente por la clave: repetir devuelve el mismo ingreso con `yaExistia`. */
  registrarIngresoEnTx(
    tx: Tx,
    contexto: ContextoOperativo,
    persona: PersonaId,
    entrada: Readonly<{
      clave: string;
      cajaId: string;
      terceroNombre: string;
      cobros: readonly CobroDeLaCobranza[];
    }>,
  ): Promise<
    Resultado<
      Readonly<{ ingresoId: string; sucursalId: string; total: Importe; yaExistia: boolean }>,
      CodigoDeCajaParaCuentaCorriente
    >
  >;
  /** Anula el ingreso de una cobranza (todos sus cobros, con el piso de efectivo de Caja). Idempotente por la clave. */
  anularIngresoEnTx(
    tx: Tx,
    contexto: ContextoOperativo,
    persona: PersonaId,
    entrada: Readonly<{ clave: string; ingresoId: string; motivo: string }>,
  ): Promise<Resultado<Readonly<{ yaExistia: boolean }>, CodigoDeCajaParaCuentaCorriente>>;
}
