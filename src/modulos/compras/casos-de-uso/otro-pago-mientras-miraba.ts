import type { ContextoOperativo } from "../../../contexto/contexto";
import { leerImporte, textoDeImporte } from "../dominio/decimal";
import { esUuid } from "../dominio/identificadores";
import type { DependenciasDeCompras, TxDeCompras } from "./contrato";
import type { ErrorDeCompras } from "./errores";

/**
 * «Se registró otro pago de esta factura mientras mirabas la pantalla» (dueño, 26/12/2026, 2c): avisa y deja seguir. La pantalla manda, por cada factura, lo que debía y qué pagos a cuenta tenía imputados cuando la leyó;
 * acá, con las facturas ya bloqueadas, se mira si hay alguno nuevo, o un «Declarar pago». El mismo envío repetido no llega hasta acá: su clave devuelve lo hecho.
 */
export type FacturaVista = Readonly<{
  comprobanteId: string;
  /** Lo que la pantalla mostraba que se debía (texto decimal). */
  pendiente: string;
  pagos: readonly string[];
}>;

export const vistasValidas = (vistas: readonly FacturaVista[]): boolean =>
  new Set(vistas.map((v) => v.comprobanteId)).size === vistas.length &&
  vistas.every((v) => esUuid(v.comprobanteId) && leerImporte(v.pendiente) !== null);

/** Cuánto bajó lo que se debe por pagos que la pantalla no había visto, sumando las facturas; `null` si no hubo ninguno. */
export async function importeDeOtrosPagos(
  tx: TxDeCompras,
  contexto: ContextoOperativo,
  libro: DependenciasDeCompras["libroDeProveedores"],
  proveedorId: string,
  vistas: readonly FacturaVista[],
): Promise<{ ok: true; valor: string | null } | { ok: false; error: ErrorDeCompras }> {
  if (vistas.length === 0) return { ok: true, valor: null };
  const abiertos = await libro.cargosAbiertosDelProveedor(tx, contexto, { proveedorId });
  if (!abiertos.ok) return { ok: false, error: abiertos.error };
  let total = 0n;
  let hubo = false;
  for (const vista of vistas) {
    const pagos = await libro.pagosACuentaImputadosAlComprobante(tx, contexto, {
      comprobanteId: vista.comprobanteId,
    });
    if (!pagos.ok) return { ok: false, error: pagos.error };
    // Un «Declarar pago» paga la factura entera y no es un pago a cuenta: si la pantalla la mostraba con deuda, es nuevo.
    const declarado = await tx.pagosDeProveedor.vigenteDe(contexto.empresaId, vista.comprobanteId);
    if (declarado === null && pagos.valor.every((id) => vista.pagos.includes(id))) continue;
    const ahora = abiertos.valor.find((c) => c.comprobanteId === vista.comprobanteId);
    const baja =
      (leerImporte(vista.pendiente) ?? 0n) - (leerImporte(ahora?.pendiente ?? "0") ?? 0n);
    if (baja <= 0n) continue;
    hubo = true;
    total += baja;
  }
  return { ok: true, valor: hubo ? textoDeImporte(total) : null };
}
