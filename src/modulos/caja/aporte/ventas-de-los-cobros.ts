import type { Importe } from "../../../primitivas/dinero/importe";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";

/**
 * Lo que la planilla de cobros de la caja del día necesita de ventas y de facturación: por cada cobro, a qué ticket o tickets corresponde y con
 * qué factura se identifica. Caja DECLARA este puerto (no importa ventas, fiscal ni las facturas cargadas) y la composición lo implementa, en la
 * transacción de quien llama. Solo lectura.
 */
export type FormaDeSaldado = "COBRADO" | "NOTA_DE_CREDITO" | "COMPENSACION";

export type TicketDeUnCobro = Readonly<{
  id: string;
  numero: number;
  estado: string;
  /** Solo de una venta a cuenta EMITIDA que ya no debe nada (la misma regla que «Tickets del día»): con qué se saldó; si no, vacío. */
  saldadoCon: readonly FormaDeSaldado[];
  total: Importe;
}>;

export type FacturaDeUnCobro = Readonly<{
  /** `FACTURA_A`, `FACTURA_B`, `FACTURA_C` o `FACTURA_T`. */
  tipo: string;
  puntoDeVentaNumero: number;
  numero: string | null;
  estado: string;
  /** `SISTEMA`: emitida desde acá; `CARGADA`: registrada a mano o importada. */
  origen: "SISTEMA" | "CARGADA";
}>;

export type VentaDeUnCobro = Readonly<{
  /** Ordenados por número; vacío si el cobro no es de un ticket ni salda ninguno. */
  tickets: readonly TicketDeUnCobro[];
  /** Las que valen hoy; vacío si no hay ninguna. */
  facturas: readonly FacturaDeUnCobro[];
}>;

export type CobroAIdentificar = Readonly<{
  cobroId: string;
  origen: Readonly<{ tipo: string; id: string }>;
}>;

export interface VentasDeLosCobros {
  /** Por `cobroId`; un cobro que no vuelve no tiene venta que mostrar. */
  deLosCobros(
    tx: unknown,
    empresaId: EmpresaId,
    cobros: readonly CobroAIdentificar[],
  ): Promise<ReadonlyMap<string, VentaDeUnCobro>>;
}
