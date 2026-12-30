import type { ContextoOperativo } from "../../../contexto/contexto";
import type { Importe } from "../../../primitivas/dinero/importe";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import {
  CLASE_DE_LA_DEVOLUCION_DE_SENA,
  imputarEnTx,
  registrarAsientoEnTx,
  type ErrorDelLibro,
  type TxDeSaldos,
} from "../../saldos_de_partes/publico";
import {
  ORDEN_DE_LA_DEVOLUCION_DE_LA_SENA,
  ORDEN_DE_LA_SENA,
  ORIGEN_DE_LA_COBRANZA_A_CUENTA,
  ORIGEN_DE_LA_DEVOLUCION_DE_LA_SENA,
  claveDeLaImputacionDeLaDevolucionDeSena,
  claveDelAsientoDeLaCobranza,
} from "../dominio/cobranza-a-cuenta";

export type ErrorAlDevolverLaSenaEnElLibro = ErrorDelLibro | "SENA_NO_ENCONTRADA";

/**
 * Lo devuelto de una seña en la cuenta del cliente: un cargo por ese importe, imputado contra la seña, en la transacción de quien llama y SIN autorizar. No toca Caja: quien llama saca la plata en la
 * misma transacción. La seña no se borra ni se cambia; lo que queda retenido baja en lo devuelto. Previene: que la cuenta siga mostrando como del cliente una plata que ya se le dio.
 * El tope lo impone la base: no se imputa contra la seña más de lo que vale.
 */
export async function devolverLaSenaEnElLibroEnTx(
  tx: TxDeSaldos,
  contexto: ContextoOperativo,
  entrada: Readonly<{ ingresoId: string; movimientoDeDineroId: string; importe: Importe }>,
): Promise<Resultado<Readonly<{ asientoId: string }>, ErrorAlDevolverLaSenaEnElLibro>> {
  const sena = await tx.asientos.porOrigen(
    contexto.empresaId,
    ORIGEN_DE_LA_COBRANZA_A_CUENTA,
    entrada.ingresoId,
    ORDEN_DE_LA_SENA,
  );
  if (sena === null) return err("SENA_NO_ENCONTRADA");
  const reparto = await tx.asientos.distribucionDe(contexto.empresaId, sena.id);
  const centroDeCosto = reparto[0]?.centroDeCosto;
  if (centroDeCosto === undefined) throw new Error("invariante rota: una seña sin su sucursal");
  const cargo = await registrarAsientoEnTx(tx, contexto, {
    parteId: sena.parteId,
    sentido: "A_COBRAR",
    clase: CLASE_DE_LA_DEVOLUCION_DE_SENA,
    importe: entrada.importe,
    origen: {
      tipo: ORIGEN_DE_LA_DEVOLUCION_DE_LA_SENA,
      id: entrada.movimientoDeDineroId,
      orden: ORDEN_DE_LA_DEVOLUCION_DE_LA_SENA,
    },
    clave: claveDelAsientoDeLaCobranza(
      entrada.movimientoDeDineroId,
      ORDEN_DE_LA_DEVOLUCION_DE_LA_SENA,
    ),
    hechoEn: contexto.ahora,
    distribucion: [{ centroDeCosto, importe: entrada.importe }],
  });
  if (!cargo.ok) return cargo;
  const imputada = await imputarEnTx(tx, contexto, {
    saldanteId: sena.id,
    repartos: [{ saldadoId: cargo.valor.asientoId, importe: entrada.importe }],
    clave: claveDeLaImputacionDeLaDevolucionDeSena(entrada.movimientoDeDineroId),
  });
  return imputada.ok ? ok({ asientoId: cargo.valor.asientoId }) : imputada;
}
