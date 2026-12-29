import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import {
  anularAsientoEnTx,
  type ErrorDelLibro,
  type TxDeSaldos,
} from "../../saldos_de_partes/publico";
import {
  DETALLE_DE_LA_ANULACION_DE_LA_COBRANZA_A_CUENTA,
  ORDEN_DE_LA_SENA,
  ORIGEN_DE_LA_COBRANZA_A_CUENTA,
  claveDeLaAnulacionDeLaCobranzaACuenta,
} from "../dominio/cobranza-a-cuenta";

export type ErrorAlAnularLaSenaEnElLibro =
  | ErrorDelLibro
  | "SENA_NO_ENCONTRADA"
  /** La seña ya se aplicó a una deuda: primero se deshace la aplicación (DEC-RES-125, acta A-66 B2). */
  | "SENA_YA_APLICADA";

/**
 * El espejo de la SEÑA de un ingreso en la cuenta del cliente, en la transacción de quien llama y SIN autorizar. No toca Caja: quien llama anula el ingreso en la misma transacción, con sus permisos.
 * Previene: que la anulación de la seña deshaga sin avisar una aplicación, o que quede la seña en la cuenta con la plata anulada en la caja.
 */
export async function anularLaSenaEnElLibroEnTx(
  tx: TxDeSaldos,
  contexto: ContextoOperativo,
  entrada: Readonly<{ ingresoId: string; clave: string }>,
): Promise<Resultado<Readonly<{ yaExistia: boolean }>, ErrorAlAnularLaSenaEnElLibro>> {
  const sena = await tx.asientos.porOrigen(
    contexto.empresaId,
    ORIGEN_DE_LA_COBRANZA_A_CUENTA,
    entrada.ingresoId,
    ORDEN_DE_LA_SENA,
  );
  if (sena === null) return err("SENA_NO_ENCONTRADA");
  const estado = await tx.saldos.estadoDeAsiento(contexto.empresaId, sena.id);
  if (estado !== null && !estado.anulado && estado.imputado.unidades !== 0n) {
    return err("SENA_YA_APLICADA");
  }
  const espejo = await anularAsientoEnTx(tx, contexto, {
    asientoId: sena.id,
    detalle: DETALLE_DE_LA_ANULACION_DE_LA_COBRANZA_A_CUENTA,
    clave: claveDeLaAnulacionDeLaCobranzaACuenta(entrada.clave, ORDEN_DE_LA_SENA),
  });
  return espejo.ok ? ok({ yaExistia: espejo.valor.yaExistia }) : espejo;
}
