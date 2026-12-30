import "server-only";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import {
  excepcionesDelDia,
  type DependenciasDeExcepcionesWeb,
  type ExcepcionesParaLaPantalla,
} from "../../../src/composicion/excepciones-de-negativo-web";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import { web } from "./composicion";
import { dependenciasDeSesion } from "./sesion";
import { laSucursalDeStock } from "./stock";

/**
 * La pestaña «Excepciones» de stock (DEC-STK-025): una LECTURA fina (ADR-015, punto 2). Resuelve DÓNDE se mira (`laSucursalDeStock`, la sucursal elegida en el dispositivo y validada contra el
 * alcance: nunca «todas», nunca la del navegador) y llama a `src/composicion/excepciones-de-negativo-web.ts`; el permiso `stock.ver` lo decide la consulta en el servidor. No escribe ni audita.
 */

const dependencias: DependenciasDeExcepcionesWeb = {
  consultas: web.consultasDeStock,
  platosCompartidos: web.consultaDePlatosCompartidosAnulados,
  respuesta: dependenciasDeSesion.respuesta,
};

/** Las excepciones del día pedido (o de hoy en Argentina) en la sucursal elegida. `crudo` es lo que vino en la dirección: la composición valida su forma. */
export async function cargarLasExcepciones(
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<ExcepcionesParaLaPantalla>> {
  const sucursal = await laSucursalDeStock(contexto);
  if (!sucursal.ok) return sucursal;
  return excepcionesDelDia(dependencias, contexto, sucursal.dato, crudo);
}
