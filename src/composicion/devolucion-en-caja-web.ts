import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type { ErrorDeDevolucion } from "../modulos/compras/publico";
import { cajasAbiertasParaPagar, type DependenciasDePagoDeFacturaWeb } from "./pago-de-factura-web";
import type { Web } from "./web";

/**
 * Anular un pago cuya caja ya cerró (A-116): lo que la hoja necesita para elegir dónde entra el efectivo. La sucursal y el importe salen del egreso (los trae el rechazo del servidor), nunca del navegador; las cajas
 * son las ABIERTAS de esa sucursal que la persona puede ver. Solo lee: al anular, el servidor vuelve a verificar la caja. Si no se pueden leer, `null` y la hoja muestra el rechazo como siempre.
 */
export type DevolucionParaLaPantalla = Readonly<{
  efectivo: string;
  sucursal: string;
  cajas: readonly Readonly<{ cajaId: string; nombre: string }>[];
}>;

export type DependenciasDeLaDevolucion = Pick<
  DependenciasDePagoDeFacturaWeb,
  "consultasDeCaja" | "respuesta"
> &
  Readonly<{
    consultasDeEmpresas: () => Pick<ReturnType<Web["consultasDeEmpresas"]>, "sucursalesElegibles">;
  }>;

export const esDevolucionEnCaja = (error: unknown): error is ErrorDeDevolucion =>
  typeof error === "object" &&
  error !== null &&
  (error as { error?: unknown }).error === "DEVOLUCION_EN_CAJA";

export async function datosDeLaDevolucion(
  d: DependenciasDeLaDevolucion,
  contexto: ContextoOperativo,
  rechazo: ErrorDeDevolucion,
): Promise<DevolucionParaLaPantalla | null> {
  const sucursales = await d.consultasDeEmpresas().sucursalesElegibles(contexto);
  const sucursal = sucursales.ok
    ? sucursales.valor.find((s) => s.id === rechazo.sucursalId)
    : undefined;
  if (sucursal === undefined) return null;
  const cajas: Respuesta<Readonly<{ cajas: DevolucionParaLaPantalla["cajas"] }>> =
    await cajasAbiertasParaPagar(d, contexto, rechazo.sucursalId);
  return cajas.ok
    ? { efectivo: rechazo.efectivo, sucursal: sucursal.nombre, cajas: cajas.dato.cajas }
    : null;
}
