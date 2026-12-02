import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";

/**
 * Qué grupos pueden aparecer en la guía de la carta (0127; dueño, 02/12/2026). Función PURA, sin base ni reloj: la regla vive UNA vez acá y la base la repite con el CHECK
 * `grupo_de_elecciones_guia_ck` (un grupo de tamaño, clase VARIANTE, nunca está marcado). La marca nace en false (todo nace cerrado): solo se pone a propósito.
 */
export type ErrorDeMarcaDeGuia = "GRUPO_DE_TAMANO_NO_VA_A_LA_GUIA" | "GRUPO_INACTIVO";

/** La clase viaja como texto (la de `ClaseDeGrupo`): así esta regla pura no importa el modelo y sus mutantes se miden solos. */
export type GrupoParaLaGuia = Readonly<{
  clase: string;
  activo: boolean;
}>;

/**
 * Valida el ESTADO que se quiere para el grupo. Sacarlo de la guía siempre se puede (aunque el grupo ya esté desactivado o sea de tamaño: lo deja cerrado). Ponerlo exige que
 * el grupo no sea de tamaño (los tamaños nunca llevan guía) y que esté activo (un grupo desactivado no sale en la carta, así que no tiene sentido marcarlo).
 */
export function validarMarcaDeGuia(
  grupo: GrupoParaLaGuia,
  enLaGuia: boolean,
): Resultado<boolean, ErrorDeMarcaDeGuia> {
  if (!enLaGuia) return ok(false);
  if (grupo.clase === "VARIANTE") return err("GRUPO_DE_TAMANO_NO_VA_A_LA_GUIA");
  if (!grupo.activo) return err("GRUPO_INACTIVO");
  return ok(true);
}
