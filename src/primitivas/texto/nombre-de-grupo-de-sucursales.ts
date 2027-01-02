import type { Resultado } from "../resultado/resultado";
import { textoDeUnaLineaDesdeTexto, type MotivoDeTextoInvalido } from "./texto-de-una-linea";

/**
 * FICHA DEL DATO: NOMBRE DE UN GRUPO DE SUCURSALES («Hosterías del lago»). Obligatorio, de 1 a 80 caracteres y con al menos una letra; se apoya en `texto-de-una-linea` (lista de
 * PERMITIDOS). Único entre los grupos activos de la empresa sin distinguir mayúsculas (`grupo_de_sucursales_nombre_uk`, 0500), que repite el largo en `grupo_de_sucursales_nombre_ck`.
 * SUPUESTO (DEC-CAT-101): el largo (80, el mismo que el nombre de una tarifa).
 * Previene: dos grupos «Lago» y «LAGO» y un campo con un tope distinto del que acepta el servidor.
 */
export const LARGO_MAXIMO_DEL_NOMBRE_DE_GRUPO = 80;

export function nombreDeGrupoDesdeTexto(texto: string): Resultado<string, MotivoDeTextoInvalido> {
  return textoDeUnaLineaDesdeTexto(texto, {
    maximo: LARGO_MAXIMO_DEL_NOMBRE_DE_GRUPO,
    exigirUnaLetra: true,
  });
}
