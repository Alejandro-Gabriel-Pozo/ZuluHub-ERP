import type { ImputacionPedida, ReglaDeReparto } from "../reparto-del-gasto";

/**
 * Los datos del informe «Gasto por rubro y sucursal» (Compras, tramo GS-4). Solo tipos: el cálculo está en `armar-informe.ts`. Todo importe es texto decimal en pesos (ADR-006); el mes es `AAAA-MM`.
 */

/** Un renglón de un gasto tal como está guardado: su rubro, su alícuota y su neto e IVA de línea. */
export type RenglonDeGastoParaElInforme = Readonly<{
  /** `null` = un renglón anterior a los rubros («Sin rubro»). */
  rubroId: string | null;
  /** `NO_GRAVADO`, `EXENTO`, la alícuota de IVA o `null` en una factura B o C (que no discrimina). */
  alicuota: string | null;
  neto: string;
  iva: string;
}>;

/** Un gasto NO anulado con lo que hace falta para repartirlo: sus renglones, su IVA no computable y su imputación VIGENTE (la del último ajuste). */
export type GastoParaElInforme = Readonly<{
  id: string;
  /** El mes en que cuenta: su período o, si no tiene, el mes de la fecha del comprobante (último recurso, la fecha de negocio). */
  mes: string;
  /** `iva − crédito fiscal computable`: lo que no se puede tomar como crédito y por eso es costo (decisión del dueño 04/12/2026; NV contador). */
  ivaNoComputable: string;
  renglones: readonly RenglonDeGastoParaElInforme[];
  imputaciones: readonly ImputacionPedida[];
  /** La regla de centavos de la imputación vigente. */
  regla: ReglaDeReparto;
}>;

/** Una salida de Caja imputable a un gasto (no anulada, de gasto menor u otro), con su marca vigente si la tiene. */
export type SalidaParaElInforme = Readonly<{
  id: string;
  /** `null` = una salida anterior a GS-CAJA («Sin rubro»). */
  rubroId: string | null;
  /** La sucursal a la que se imputa: la imputada o, si no hay, la de la caja. */
  sucursalId: string;
  importe: string;
  /** El mes de la jornada de caja (`fecha_negocio`, hora de Argentina). */
  mes: string;
  /** El gasto NO anulado contra el que su marca vigente la cubre; `null` = sin marca vigente, o marca vigente de un gasto anulado (la salida vuelve al informe). */
  gastoDeLaMarca: string | null;
}>;

/** Las sucursales que ve quien pide: todas, o solo estas (una lista vacía no ve ninguna). «Sin sucursal» exige `TODAS`. */
export type AlcanceDelInforme = "TODAS" | readonly string[];

export type FilaDelInforme = Readonly<{
  /** `null` = «Sin rubro». */
  rubroId: string | null;
  rubro: string | null;
  /** `null` = «Sin sucursal» (administración central). */
  sucursalId: string | null;
  mes: string;
  /** Lo que cargan los gastos de Compras: neto + IVA no computable. */
  compras: string;
  /** Lo que salió de Caja (total pagado). */
  caja: string;
  total: string;
}>;

export type SalidaConFactura = Readonly<{
  salidaId: string;
  rubroId: string | null;
  rubro: string | null;
  sucursalId: string;
  mes: string;
  importe: string;
  gastoId: string;
}>;

export type InformeDeGasto = Readonly<{
  desde: string;
  hasta: string;
  mesDesde: string;
  mesHasta: string;
  filas: readonly FilaDelInforme[];
  totales: Readonly<{ compras: string; caja: string; total: string }>;
  /** Las salidas de Caja que NO suman porque ya tienen su factura (marca vigente de un gasto no anulado). */
  salidasConFactura: readonly SalidaConFactura[];
}>;
