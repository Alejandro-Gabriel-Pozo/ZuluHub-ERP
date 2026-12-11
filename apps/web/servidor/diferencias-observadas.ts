import "server-only";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import {
  diferenciasDeLaSucursal,
  type DependenciasDeDiferenciasWeb,
  type DiferenciasParaLaPantalla,
} from "../../../src/composicion/diferencias-observadas-web";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import { web } from "./composicion";
import { dependenciasDeSesion } from "./sesion";
import { laSucursalDeStock } from "./stock";

/**
 * La pestaña «Diferencias observadas» de stock (DEC-STK-022): una LECTURA fina (ADR-015, punto 2). Resuelve DÓNDE se mira (`laSucursalDeStock`, la sucursal elegida en el dispositivo y validada contra el
 * alcance: nunca «todas», nunca la del navegador) y llama a `src/composicion/diferencias-observadas-web.ts`; el permiso `costos.ver` lo decide la consulta en el servidor. No escribe ni audita.
 */

const dependencias: DependenciasDeDiferenciasWeb = {
  consultas: web.consultasDeStock,
  respuesta: dependenciasDeSesion.respuesta,
};

/** Las diferencias observadas de la sucursal elegida en el período pedido. `crudo` es lo que vino en la dirección: la composición valida su forma. */
export async function cargarLasDiferencias(
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<DiferenciasParaLaPantalla>> {
  const sucursal = await laSucursalDeStock(contexto);
  if (!sucursal.ok) return sucursal;
  return diferenciasDeLaSucursal(dependencias, contexto, sucursal.dato, crudo);
}
