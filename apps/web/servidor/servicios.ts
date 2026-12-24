import "server-only";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import {
  abrirElServicio,
  cerrarElServicio,
  detalleDelServicioParaLaPantalla,
  servicioAbiertoParaLaPantalla,
  serviciosParaLaPantalla,
  type DependenciasDeServiciosWeb,
  type DetalleDelServicioParaLaPantalla,
  type ListaDeServiciosParaLaPantalla,
  type ServicioAbiertoParaLaPantalla,
} from "../../../src/composicion/servicios-web";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import { laSucursal } from "./cajas";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { dependenciasDeSesion } from "./sesion";

/**
 * Los servicios de la sucursal (SAL-SRV): la franja «abrir/cerrar el servicio» de la venta rápida y del salón, la lista y el detalle. Finas a propósito (ADR-015, punto 2): resuelven QUIÉN y DÓNDE
 * actúa y llaman a `src/composicion/servicios-web.ts`, donde se prueba todo lo demás. La sucursal la fija el SERVIDOR (la elegida en este dispositivo, validada contra las que la persona puede
 * elegir, `laSucursal`), nunca la que diga el navegador; sin ninguna, el genérico (nunca se asume «todas»). El permiso (`servicio.ver`, `servicio.abrir`, `servicio.cerrar`) lo decide cada caso de uso
 * o consulta dentro de su transacción: acá no se decide ninguno.
 */

const dependencias: DependenciasDeServiciosWeb = {
  consultas: web.consultasDeServicio,
  casosDeUso: web.casosDeUsoDeVentas,
  consultasDeIdentidad: web.consultasDeIdentidad,
  consultasDeSalon: web.consultasDeSalon,
  respuesta: dependenciasDeSesion.respuesta,
};

/** El servicio abierto de la sucursal elegida (o `null`), para la franja. Con el contexto que ya resolvió la página. */
export async function servicioAbiertoDeLaPagina(
  contexto: ContextoOperativo,
): Promise<Respuesta<ServicioAbiertoParaLaPantalla>> {
  const sucursal = await laSucursal(contexto);
  if (!sucursal.ok) return sucursal;
  return servicioAbiertoParaLaPantalla(dependencias, contexto, sucursal.dato);
}

/** Una página de la lista de servicios de la sucursal elegida. `despuesDe` es lo que la dirección trae (se valida adentro). */
export async function serviciosDeLaPagina(
  contexto: ContextoOperativo,
  despuesDe: unknown,
): Promise<Respuesta<ListaDeServiciosParaLaPantalla>> {
  const sucursal = await laSucursal(contexto);
  if (!sucursal.ok) return sucursal;
  return serviciosParaLaPantalla(dependencias, contexto, sucursal.dato, { despuesDe });
}

/** El detalle de un servicio; el alcance (la sucursal del servicio) lo valida la consulta. */
export function detalleDelServicioDeLaPagina(
  contexto: ContextoOperativo,
  servicioId: string,
  despuesDe: unknown,
): Promise<Respuesta<DetalleDelServicioParaLaPantalla>> {
  return detalleDelServicioParaLaPantalla(dependencias, contexto, { servicioId, despuesDe });
}

export function abrirElServicioDeLaSucursal(pedido: unknown) {
  return conLaEmpresa(async (contexto) => {
    const sucursal = await laSucursal(contexto);
    if (!sucursal.ok) return sucursal;
    return abrirElServicio(dependencias, contexto, sucursal.dato, pedido);
  });
}

export function cerrarElServicioDeLaSucursal(pedido: unknown) {
  return conLaEmpresa((contexto) => cerrarElServicio(dependencias, contexto, pedido));
}
