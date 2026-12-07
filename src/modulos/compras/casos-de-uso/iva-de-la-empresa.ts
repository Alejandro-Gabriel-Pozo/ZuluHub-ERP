import type { ContextoOperativo } from "../../../contexto/contexto";
import type { CondicionDeIvaDeLaEmpresa } from "../dominio/comprobante";

/**
 * La condición de la EMPRESA frente al IVA, que declara compras y IMPLEMENTA la composición con fiscal (compras no importa fiscal): de ella depende si el IVA
 * discriminado de un comprobante A es crédito fiscal o costo (DEC-0322). `null` si no se puede leer (la empresa no tiene datos fiscales confirmados): con IVA
 * discriminado el comprobante no se registra (cierra, no supone).
 * Genérico sobre la transacción (`TxDeCompras`, la del contrato) para que este archivo no importe el contrato y no haya ciclo de tipos.
 *  - `condicion`: la de HOY (la última versión confirmada). La usa el IVA al costo de la mercadería (DEC-0324, «la condición de hoy»).
 *  - `condicionEn`: la vigente en un instante (COM-03b): la versión confirmada con mayor vigencia entre las que ya empezaron a ese instante, o `null` si no se puede determinar (sin emisor, sin versión confirmada a esa fecha o una
 *    condición fuera de las tres). La usa el crédito fiscal (la de la fecha del comprobante y la del período) y la usará la marca del libro (COM-04b).
 */
/** Desde cuándo rigen los datos fiscales confirmados de la empresa (COM-03b): sin emisor principal, con emisor pero sin ninguna versión confirmada, o la vigencia de la versión confirmada MÁS ANTIGUA. */
export type VigenciaDeLosDatosFiscales =
  | Readonly<{ tipo: "SIN_EMISOR" }>
  | Readonly<{ tipo: "SIN_VERSIONES" }>
  | Readonly<{ tipo: "DESDE"; desde: Date }>;

export type IvaDeLaEmpresa<Tx> = Readonly<{
  condicion(tx: Tx, contexto: ContextoOperativo): Promise<CondicionDeIvaDeLaEmpresa | null>;
  condicionEn(
    tx: Tx,
    contexto: ContextoOperativo,
    instante: Date,
  ): Promise<CondicionDeIvaDeLaEmpresa | null>;
  /** Para explicar por qué no hay condición: si la empresa nunca cargó datos fiscales o si la fecha del comprobante es anterior a la vigencia más antigua. */
  vigenciaDeLosDatos(tx: Tx, contexto: ContextoOperativo): Promise<VigenciaDeLosDatosFiscales>;
}>;
