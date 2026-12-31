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
  /** La caja que se eligió ya no se puede usar (cerró, está en cierre, se desactivó): se dice eso y se elige otra. */
  laElegidaNoSirve: boolean;
  cajas: readonly Readonly<{ cajaId: string; nombre: string }>[];
}>;

export type DependenciasDeLaDevolucion = Pick<
  DependenciasDePagoDeFacturaWeb,
  "consultasDeCaja" | "respuesta"
> &
  Readonly<{
    consultasDeEmpresas: () => Pick<ReturnType<Web["consultasDeEmpresas"]>, "sucursalesElegibles">;
  }>;

/** Los motivos que hablan de la caja elegida (los textos de esos errores son los de PAGAR: acá no sirven). */
const DE_LA_CAJA_ELEGIDA: ReadonlySet<ErrorDeDevolucion["porque"]> = new Set([
  "CAJA_NO_ENCONTRADA",
  "CAJA_INACTIVA",
  "SIN_SESION_ABIERTA",
  "CAJA_EN_CIERRE",
  "JORNADA_DE_CAJA_NO_ABIERTA",
  "INGRESO_DE_CAJA_RECHAZADO",
]);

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
    ? {
        efectivo: rechazo.efectivo,
        sucursal: sucursal.nombre,
        laElegidaNoSirve: DE_LA_CAJA_ELEGIDA.has(rechazo.porque),
        cajas: cajas.dato.cajas,
      }
    : null;
}
