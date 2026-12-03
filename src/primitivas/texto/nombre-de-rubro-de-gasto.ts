import type { Resultado } from "../resultado/resultado";
import { ok } from "../resultado/resultado";
import { textoDeUnaLineaDesdeTexto, type MotivoDeTextoInvalido } from "./texto-de-una-linea";

/**
 * FICHA DEL DATO: NOMBRE DE UN RUBRO DE GASTO («Electricidad», «Alquiler», «Honorarios»; Compras, tramo GS-1, decisión del dueño del 03/12/2026). Obligatorio, de 1 a 80 caracteres y con al menos
 * una letra; se apoya en `texto-de-una-linea` (lista de PERMITIDOS). Único por empresa sin distinguir mayúsculas ni composición de tildes (también entre los desactivados): lo compara la CLAVE
 * (`claveDeNombre`, la misma de los nombres del catálogo), que la deriva la aplicación y guarda la base (`rubro_de_gasto_nombre_uk`, 0129). El largo lo repite la base (`rubro_de_gasto_nombre_ck`)
 * y lo compara una prueba de integración. Vive acá, una sola vez, para que el dominio, el formulario de la web y la prueba de la base lo importen.
 * Previene: dos rubros «Electricidad» y «ELECTRICIDAD», un nombre que el PDF no puede dibujar y un campo de la pantalla con un tope distinto del que acepta el servidor.
 */
export const LARGO_MAXIMO_DEL_NOMBRE_DE_RUBRO_DE_GASTO = 80;

export function nombreDeRubroDeGastoDesdeTexto(
  texto: string,
): Resultado<string, MotivoDeTextoInvalido> {
  return textoDeUnaLineaDesdeTexto(texto, {
    maximo: LARGO_MAXIMO_DEL_NOMBRE_DE_RUBRO_DE_GASTO,
    exigirUnaLetra: true,
  });
}

/**
 * FICHA DEL DATO: CÓDIGO CONTABLE DE UN RUBRO DE GASTO (opcional). Texto libre de una línea, de 1 a 40 caracteres, SIN validar contra ningún plan de cuentas (no existe: decisión del 18/11/2026,
 * «nunca modo contable»): solo sirve para que el contador mapee el rubro a su cuenta al exportar. Ausente o en blanco es «sin código» (`null`). Misma lista de PERMITIDOS que el nombre, sin exigir una
 * letra (un código puede ser «5.1.01»). El largo lo repite la base (`rubro_de_gasto_codigo_ck`).
 */
export const LARGO_MAXIMO_DEL_CODIGO_CONTABLE_DE_RUBRO = 40;

export function codigoContableDeRubroDesdeTexto(
  texto: string | null | undefined,
): Resultado<string | null, MotivoDeTextoInvalido> {
  if (texto === null || texto === undefined || texto.trim() === "") return ok(null);
  return textoDeUnaLineaDesdeTexto(texto, {
    maximo: LARGO_MAXIMO_DEL_CODIGO_CONTABLE_DE_RUBRO,
    exigirUnaLetra: false,
  });
}
