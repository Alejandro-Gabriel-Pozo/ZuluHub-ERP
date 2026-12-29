import "server-only";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import {
  emitirDesdeEstadia,
  verFacturaDeEstadia,
  type DependenciasDeFacturaDeEstadiaWeb,
  type VistaDeFacturaDeEstadia,
} from "../../../src/composicion/factura-de-estadia-web";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { conIntentoInmediato } from "./facturacion";
import { sucursalDeTrabajo } from "./reservas";
import { dependenciasDeSesion } from "./sesion";

/** El servidor de «facturar la estadía». La empresa y la persona salen de la sesión; la sucursal, del dispositivo; del pedido no viene ningún importe. */
const dependencias: DependenciasDeFacturaDeEstadiaWeb = {
  factura: web.facturaDeEstadia,
  consultasDeVentas: web.consultasDeVentas,
  respuesta: dependenciasDeSesion.respuesta,
};

export async function cargarLaFacturaDeLaEstadia(
  contexto: ContextoOperativo,
  pedido: unknown,
): Promise<Respuesta<VistaDeFacturaDeEstadia>> {
  const sucursal = await sucursalDeTrabajo(contexto);
  return sucursal.ok
    ? verFacturaDeEstadia(dependencias, contexto, sucursal.dato, pedido)
    : sucursal;
}

export function verLaFacturaDeLaEstadia(
  pedido: unknown,
): Promise<Respuesta<VistaDeFacturaDeEstadia>> {
  return conLaEmpresa((contexto) => cargarLaFacturaDeLaEstadia(contexto, pedido));
}

/** Idempotente por la clave de la pantalla; después pide el intento inmediato de ARCA, como las otras emisiones. */
export function emitirLaFacturaDeLaEstadia(
  pedido: unknown,
): Promise<Respuesta<Readonly<{ comprobanteId: string; yaExistia: boolean }>>> {
  return conLaEmpresa(async (contexto) => {
    const sucursal = await sucursalDeTrabajo(contexto);
    if (!sucursal.ok) return sucursal;
    return conIntentoInmediato(
      contexto,
      await emitirDesdeEstadia(dependencias, contexto, sucursal.dato, pedido),
    );
  });
}
