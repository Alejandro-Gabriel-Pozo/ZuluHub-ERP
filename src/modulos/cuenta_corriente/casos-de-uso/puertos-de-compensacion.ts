import type { EmpresaId } from "../../../primitivas/identificadores/marca";

/** El comprobante que está detrás de un cargo, tal como se nombra en la hoja de compensar. */
export type DocumentoDeUnCargo =
  | Readonly<{
      tipo: "FACTURA_DE_VENTA";
      comprobante: string;
      puntoDeVenta: number;
      numero: number;
    }>
  | Readonly<{
      tipo: "FACTURA_DE_COMPRA";
      comprobante: string;
      puntoDeVenta: number;
      numero: number;
    }>
  | Readonly<{ tipo: "TICKET"; numero: number; esDelSalon: boolean }>;

/** Un cargo del libro y de dónde viene: el origen del asiento (`fiscal.comprobante`, `compras.factura`, `ventas.ticket`). */
export type CargoParaNombrar = Readonly<{
  asientoId: string;
  origenTipo: string;
  origenId: string;
}>;

/**
 * Lo que la hoja de compensar necesita de OTROS módulos, con tipos propios (D; mismo patrón que `ApoyoDeLaExportacion`): el número de la factura o del ticket detrás de cada cargo (lo saben fiscal,
 * compras y ventas). Lo implementa la composición, el único lugar donde se tocan los módulos; solo lectura, sin autorizar (autoriza la consulta con `cuenta_corriente.ver`, igual que el estado de cuenta).
 */
export interface ApoyoDeLaCompensacion<Tx> {
  /** El documento de cada cargo, por id de asiento; un cargo cuyo origen no se conoce o no existe en la empresa no figura. Una sola lectura por origen, no una por cargo. */
  documentosDeLosCargos(
    tx: Tx,
    empresa: EmpresaId,
    cargos: readonly CargoParaNombrar[],
  ): Promise<ReadonlyMap<string, DocumentoDeUnCargo>>;
}
