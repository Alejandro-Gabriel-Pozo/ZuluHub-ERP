import { hoyEnArgentina } from "../../../primitivas/tiempo/fecha-civil-hasta-hoy";
import type { FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import {
  ESTADOS_DE_PRESUPUESTO,
  estaVencido,
  puedePasarA,
  validezPasada,
  type EstadoDePresupuesto,
} from "../dominio/estados";
import type { Presupuesto } from "../persistencia/repositorio-de-presupuestos";

/** Las reglas que las consultas necesitan (una consulta no importa el dominio, ADR-005). */

/** `vencido` se deriva de la fecha de hoy en Argentina: no se guarda. */
export type PresupuestoListado = Presupuesto &
  Readonly<{
    vencido: boolean;
    /** Aceptarlo pide confirmar: pasó su validez y todavía no se contestó (enviado o en borrador). */
    confirmarAlAceptar: boolean;
    cliente: string;
  }>;

export function paraLaLectura(
  p: Presupuesto,
  ahora: Date,
  nombres: ReadonlyMap<string, string>,
): PresupuestoListado {
  const hoy = hoyEnArgentina(ahora);
  if (!hoy.ok) throw new Error("no se puede saber qué día es en Argentina");
  const cliente = nombres.get(p.parteId);
  // La parte es de la misma empresa por clave foránea: que falte es un defecto, no un caso.
  if (cliente === undefined) throw new Error("el cliente del presupuesto no se puede leer");
  const vencido = estaVencido(p.estado, p.validezHasta as FechaCivil, hoy.valor);
  const confirmarAlAceptar =
    puedePasarA(p.estado, "ACEPTADO") && validezPasada(p.validezHasta as FechaCivil, hoy.valor);
  return { ...p, vencido, confirmarAlAceptar, cliente };
}

/** Un estado pedido como filtro: `null` si no es uno de la lista. */
export const estadoDesdeTexto = (texto: string | undefined): EstadoDePresupuesto | null =>
  ESTADOS_DE_PRESUPUESTO.find((e) => e === texto) ?? null;
