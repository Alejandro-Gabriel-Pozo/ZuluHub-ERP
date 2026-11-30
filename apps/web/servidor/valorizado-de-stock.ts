import "server-only";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import {
  valorizadoDelDeposito,
  type DependenciasDeValorizadoWeb,
  type ValorizadoParaLaPantalla,
} from "../../../src/composicion/valorizado-web";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import { web } from "./composicion";
import { dependenciasDeSesion } from "./sesion";
import { laSucursalDeStock } from "./stock";

/**
 * La pestaña «Valorizado» de stock: una LECTURA fina (ADR-015, punto 2). Resuelve DÓNDE se mira (`laSucursalDeStock`, la sucursal elegida en el dispositivo y validada contra el alcance: nunca «todas»,
 * nunca la del navegador) y llama a `src/composicion/valorizado-web.ts`; el permiso `costos.ver` lo decide la consulta en el servidor. No escribe ni audita.
 */

const dependencias: DependenciasDeValorizadoWeb = {
  consultas: web.consultasDeStock,
  respuesta: dependenciasDeSesion.respuesta,
};

/** El stock valorizado del depósito pedido (o el primero) de la sucursal elegida. `crudo` es lo que vino en la dirección: la composición valida su forma. */
export async function cargarElValorizado(
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<ValorizadoParaLaPantalla>> {
  const sucursal = await laSucursalDeStock(contexto);
  if (!sucursal.ok) return sucursal;
  return valorizadoDelDeposito(dependencias, contexto, sucursal.dato, crudo);
}
