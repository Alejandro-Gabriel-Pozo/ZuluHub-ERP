import { fechaDeNegocio } from "../../../src/primitivas/tiempo/fecha-de-negocio";

/**
 * LA HORA DE CORTE DE LOS RECORRIDOS. La app construida usa el reloj real: con corte 00:00, un recorrido que siembra la caja a las 23:59 de Argentina y sigue después de la medianoche
 * queda con una caja «de ayer» (no se puede cobrar) y con otra jornada como «la de hoy». Desde las 22:00 la jornada corta a las 12:00, así el cambio de día queda a más de dos horas
 * (el job de recorridos tiene 25 minutos de tope) y la fecha de la jornada sigue siendo la del día en que se sembró. El resto del día es 00:00, como hasta ahora.
 */
const ZONA = "America/Argentina/Buenos_Aires";

export function corteDelRecorrido(ahora: Date): "00:00" | "12:00" {
  const civil = fechaDeNegocio(ahora, ZONA, "00:00");
  const desdeLas22 = fechaDeNegocio(ahora, ZONA, "22:00");
  if (!civil.ok || !desdeLas22.ok) throw new Error("no se pudo calcular el corte del recorrido");
  // Con corte 22:00 la jornada coincide con el día civil solo de las 22:00 en adelante.
  return civil.valor === desdeLas22.valor ? "12:00" : "00:00";
}

/** Fija esa hora de corte en las sucursales de la empresa y la devuelve. Va ANTES de abrir o sembrar una caja o el servicio. */
export async function fijarElCorteDelRecorrido(
  base: { query: (texto: string, parametros: unknown[]) => Promise<unknown> },
  empresa: string,
): Promise<"00:00" | "12:00"> {
  const corte = corteDelRecorrido(new Date());
  await base.query("update sucursal set hora_de_corte = $2 where empresa_id = $1", [
    empresa,
    corte,
  ]);
  return corte;
}
