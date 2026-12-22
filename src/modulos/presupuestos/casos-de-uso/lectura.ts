import { hoyEnArgentina } from "../../../primitivas/tiempo/fecha-civil-hasta-hoy";
import type { FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import { ESTADOS_DE_PRESUPUESTO, estaVencido, type EstadoDePresupuesto } from "../dominio/estados";
import type { Presupuesto } from "../persistencia/repositorio-de-presupuestos";

/** Las reglas que las consultas necesitan (una consulta no importa el dominio, ADR-005). */

/** `vencido` se deriva de la fecha de hoy en Argentina: no se guarda. */
export type PresupuestoListado = Presupuesto & Readonly<{ vencido: boolean }>;

export function conVencimiento(p: Presupuesto, ahora: Date): PresupuestoListado {
  const hoy = hoyEnArgentina(ahora);
  if (!hoy.ok) throw new Error("no se puede saber qué día es en Argentina");
  return { ...p, vencido: estaVencido(p.estado, p.validezHasta as FechaCivil, hoy.valor) };
}

/** Un estado pedido como filtro: `null` si no es uno de la lista. */
export const estadoDesdeTexto = (texto: string | undefined): EstadoDePresupuesto | null =>
  ESTADOS_DE_PRESUPUESTO.find((e) => e === texto) ?? null;
