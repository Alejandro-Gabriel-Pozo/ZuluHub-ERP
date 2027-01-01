import { fechaCivilDesdeTexto } from "../primitivas/tiempo/fecha-civil";

/** El corte AAAAMMDD de la perilla como instante (00:00 de Argentina, UTC-3); `null` si la perilla no lo fija (0, ILIMITADO o una fecha que no existe): sin corte no se carga nada. */
export function corteDeFacturas(valor: number | "ILIMITADO"): Date | null {
  if (valor === "ILIMITADO" || !Number.isInteger(valor) || valor < 10_000_101) return null;
  const t = String(valor);
  if (t.length !== 8) return null;
  const fecha = fechaCivilDesdeTexto(`${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6, 8)}`);
  if (!fecha.ok) return null;
  return new Date(`${fecha.valor}T03:00:00.000Z`);
}
