import type { ContextoOperativo } from "../../../contexto/contexto";
import type { Importe } from "../../../primitivas/dinero/importe";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import {
  CLASE_DE_LA_PENALIDAD_DE_RESERVA,
  imputarEnTx,
  registrarAsientoEnTx,
  type ErrorDelLibro,
  type TxDeSaldos,
} from "../../saldos_de_partes/publico";
import {
  ORDEN_DE_LA_RETENCION_DE_LA_SENA,
  ORDEN_DE_LA_SENA,
  ORIGEN_DE_LA_COBRANZA_A_CUENTA,
  ORIGEN_DE_LA_RETENCION_DE_LA_SENA,
  claveDeLaImputacionDeLaRetencionDeSena,
  claveDelAsientoDeLaCobranza,
} from "../dominio/cobranza-a-cuenta";

export type ErrorAlRetenerLaSenaEnElLibro = ErrorDelLibro | "SENA_NO_ENCONTRADA";

/**
 * Lo retenido de una seña: un cargo de penalidad por ese importe, imputado contra la seña, en la transacción de quien llama y SIN autorizar. No suma deuda (nace saldado) ni mueve Caja. El tope lo
 * impone la base: no se imputa contra la seña más de lo que queda de ella.
 */
export async function retenerLaSenaEnElLibroEnTx(
  tx: TxDeSaldos,
  contexto: ContextoOperativo,
  entrada: Readonly<{ ingresoId: string; resolucionId: string; importe: Importe }>,
): Promise<Resultado<Readonly<{ asientoId: string }>, ErrorAlRetenerLaSenaEnElLibro>> {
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
    clase: CLASE_DE_LA_PENALIDAD_DE_RESERVA,
    importe: entrada.importe,
    origen: {
      tipo: ORIGEN_DE_LA_RETENCION_DE_LA_SENA,
      id: entrada.resolucionId,
      orden: ORDEN_DE_LA_RETENCION_DE_LA_SENA,
    },
    clave: claveDelAsientoDeLaCobranza(entrada.resolucionId, ORDEN_DE_LA_RETENCION_DE_LA_SENA),
    hechoEn: contexto.ahora,
    distribucion: [{ centroDeCosto, importe: entrada.importe }],
  });
  if (!cargo.ok) return cargo;
  const imputada = await imputarEnTx(tx, contexto, {
    saldanteId: sena.id,
    repartos: [{ saldadoId: cargo.valor.asientoId, importe: entrada.importe }],
    clave: claveDeLaImputacionDeLaRetencionDeSena(entrada.resolucionId),
  });
  return imputada.ok ? ok({ asientoId: cargo.valor.asientoId }) : imputada;
}
