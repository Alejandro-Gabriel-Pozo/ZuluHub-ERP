import { resumenDelCobro, type MedioParaCobrar, type VentaCobrada } from "./modelo-de-cobro";

/**
 * Lo que la hoja de anular muestra de un ticket COBRADO (VFCP-9): anular devuelve el dinero en la misma operación. Todo es de lectura y viene del servidor: la pantalla NO calcula ni manda importes, solo la
 * caja. `lineas` es lo que el servidor devolvería por cada medio con que se cobró (`null`: no se puede calcular sin ambigüedad y no se muestra la lista; el servidor rechaza al intentar).
 */
export type DevolucionAlAnular = Readonly<{
  /** La única caja abierta de la sucursal; `null` si no la hay (la hoja pide abrirla y no ofrece anular). `nombre` es `null` si no se conoce. */
  caja: Readonly<{ cajaId: string; nombre: string | null }> | null;
  /** Lo ya devuelto por «Devolver» (solo se muestra si es mayor que cero). */
  yaDevuelto: Readonly<{ moneda: string; monto: string }> | null;
  lineas:
    | readonly Readonly<{
        clave: string;
        rotulo: string;
        importe: Readonly<{ moneda: string; monto: string }>;
      }>[]
    | null;
  /** Lo que se devuelve en total (lo que queda por devolver del ticket, que calcula el servidor). */
  total: Readonly<{ moneda: string; monto: string }>;
}>;

/** La hoja de anular del resultado de un cobro: se devuelve cada medio con lo que se cobró, desde la caja con que se cobró. Un ticket sin cobros en caja no devuelve nada (`null`). */
export function devolucionAlAnularDeLaVenta(
  venta: VentaCobrada,
  medios: readonly MedioParaCobrar[],
  cajaId: string | null,
): DevolucionAlAnular | null {
  if (venta.cobros.length === 0) return null;
  const resumen = resumenDelCobro(venta, medios);
  return {
    caja: cajaId === null ? null : { cajaId, nombre: null },
    yaDevuelto: null,
    total: venta.total,
    lineas: venta.cobros.map((c, i) => ({
      clave: `${c.medioDePagoId}:${c.cuentaDeCobroId ?? ""}:${i}`,
      rotulo: resumen[i]?.rotulo ?? "",
      importe: c.importe,
    })),
  };
}
