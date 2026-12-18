import type { TipoDeMedio } from "../estados";

/**
 * C4 (dueño, 17/12/2026): una empresa puede tener un medio creado a mano de tipo «OTRO» que se llama «efectivo». El sistema NO lo toca (no se renombra, no se desactiva, no se migra): crea por su cuenta el EFECTIVO
 * real (`asegurarEfectivo`) y el manual lo desactiva el dueño a mano. Mientras los dos estén activos hay que avisarlo, diciendo cuál usar en el arqueo y cuál no (dueño, 18/12/2026). Esto decide solo si hay que avisar; dónde y cómo se
 * ve es de la pantalla. Puro: sin base ni reloj (vive junto a las consultas, que no importan el dominio: ADR-005).
 *
 * Qué es «un medio manual que se llama efectivo» (SUPUESTO declarado, DEC-CAJ-123): un medio ACTIVO de tipo `OTRO` cuyo nombre, sin mayúsculas ni tildes y partido en palabras, contiene la palabra completa «efectivo»
 * («Efectivo», «EFECTIVO caja chica», «Efectivo.»; no «efectivos» ni «inefectivo»). Hay aviso solo si además existe el EFECTIVO real ACTIVO (el efectivo real no se puede desactivar, pero el dato se mira igual). Lista
 * de permitidos: cualquier otro tipo, un manual inactivo o uno sin nombre no avisan. Chequeo: `efectivo-doble.test.ts`.
 */
export type MedioParaElAviso = Readonly<{
  tipo: TipoDeMedio;
  nombre: string | null;
  activo: boolean;
}>;

/** Minúsculas, sin tildes ni diéresis, y solo letras y números separados por un espacio. */
function palabrasDelNombre(nombre: string): readonly string[] {
  return nombre
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((palabra) => palabra !== "");
}

/** Los dos medios del aviso: el nombre del EFECTIVO real (`null`: no tiene, la pantalla lo llama como a su tipo) y el del manual (el primero de la lista si hay varios). */
export type EfectivoDoble = Readonly<{ real: string | null; manual: string }>;

export function buscarEfectivoDoble(medios: readonly MedioParaElAviso[]): EfectivoDoble | null {
  const real = medios.find((m) => m.tipo === "EFECTIVO" && m.activo);
  if (real === undefined) return null;
  const manual = medios.find(
    (m) =>
      m.tipo === "OTRO" &&
      m.activo &&
      m.nombre !== null &&
      palabrasDelNombre(m.nombre).includes("efectivo"),
  );
  return manual === undefined || manual.nombre === null
    ? null
    : { real: real.nombre, manual: manual.nombre };
}
