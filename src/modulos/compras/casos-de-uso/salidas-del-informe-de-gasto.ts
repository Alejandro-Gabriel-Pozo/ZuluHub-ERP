import type { ContextoOperativo } from "../../../contexto/contexto";
import type { TxDeConsultasDeCompras } from "./contrato";

/**
 * Las salidas de Caja que lee el informe «Gasto por rubro y sucursal» (Compras, GS-4): compras declara el puerto y la composición lo implementa con caja (compras no importa caja). Solo lectura, sin guard (autoriza la
 * consulta de compras) y la empresa sale del contexto. Su propio archivo para que `contrato.ts` no crezca.
 */
export type SalidaDeCajaDelInforme = Readonly<{
  id: string;
  /** `null` = una salida anterior a GS-CAJA («Sin rubro»). */
  rubroId: string | null;
  /** La sucursal a la que se imputa: la imputada o, si no hay, la de la caja. */
  sucursalId: string;
  /** Texto decimal en pesos. */
  importe: string;
  /** La fecha de negocio de su jornada de caja, `AAAA-MM-DD`. */
  fechaNegocio: string;
}>;

export type SalidasDelInformeDeGasto = Readonly<{
  /** Las salidas de gasto menor y «otro» NO anuladas de las jornadas entre `desde` y `hasta` (ambas incluidas), hasta `limite` filas. */
  delPeriodo(
    tx: TxDeConsultasDeCompras,
    contexto: ContextoOperativo,
    entrada: Readonly<{ desde: string; hasta: string; limite: number }>,
  ): Promise<readonly SalidaDeCajaDelInforme[]>;
}>;
