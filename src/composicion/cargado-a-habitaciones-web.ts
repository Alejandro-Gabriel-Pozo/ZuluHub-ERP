import type { ContextoOperativo } from "../contexto/contexto";
import {
  importeAJson,
  importeDesdeTexto,
  sumar,
  type ImporteJson,
} from "../primitivas/dinero/importe";
import { ARS } from "../primitivas/dinero/moneda";
import type { Web } from "./web";

/**
 * «Cargado a habitaciones» del cierre del día (dueño, 25/12/2026, DEC-RES-112): el total de los tickets vigentes de la jornada que se cargaron a una habitación. Se muestra APARTE y no entra en
 * el arqueo (no es plata en caja). La suma es exacta y la hace el servidor, sobre la lectura de tickets de ventas (que exige su permiso y su sucursal).
 */
export type DependenciasDeCargadoAHabitaciones = Readonly<{
  consultas: () => Pick<ReturnType<Web["consultasDeVentas"]>, "ticketsDeLaJornada">;
}>;

/** `null` si no se cargó nada o no se puede leer: la línea no se muestra (nunca un total inventado). */
export async function totalCargadoAHabitaciones(
  d: DependenciasDeCargadoAHabitaciones,
  contexto: ContextoOperativo,
  entrada: Readonly<{ sucursalId: string; fechaDeNegocio: string }>,
): Promise<ImporteJson | null> {
  const leidos = await d.consultas().ticketsDeLaJornada(contexto, {
    sucursalId: entrada.sucursalId,
    fechaNegocio: entrada.fechaDeNegocio,
  });
  if (!leidos.ok) return null;
  let total = importeDesdeTexto(ARS, "0");
  for (const t of leidos.valor) {
    if (t.estado !== "EMITIDO" || t.cargadoAEstadiaId === null) continue;
    total = sumar(total, importeDesdeTexto(ARS, t.totalVigente));
  }
  return total.unidades === 0n ? null : importeAJson(total);
}
