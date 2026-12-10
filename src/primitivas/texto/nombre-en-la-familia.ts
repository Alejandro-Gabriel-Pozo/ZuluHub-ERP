import type { Resultado } from "../resultado/resultado";
import { claveDeNombre } from "./nombre-de-producto";
import { textoDeUnaLineaDesdeTexto, type MotivoDeTextoInvalido } from "./texto-de-una-linea";

/**
 * FICHA DEL DATO: NOMBRE DENTRO DE LA FAMILIA (FAM-1, dueño 10/12/2026). Cómo se llama un producto DENTRO de una familia agrupada en la carta y en el POS («Zero» en vez de «Coca-Cola Zero 500 cc»). Es una propiedad
 * de la PERTENENCIA, opcional, y SOLO para mostrar: el ticket, la comanda, la factura, el stock y la página del producto llevan el nombre completo. Calcado de `nombre-de-producto`: se apoya en `texto-de-una-linea`
 * (lista de PERMITIDOS), exige al menos una letra y se compara por la MISMA clave (`claveDeNombre`: NFC y minúsculas; una regla, un lugar). Largo 1 a 55 (SUPUESTO, DEC-CAT-029; Diseño proponía 60, que choca con otros topes de 60 ya escritos en el código: un nombre corto no pasa de eso y la fila de la
 * carta no se rompe; el del producto es 120); la base repite el número en su CHECK y una prueba compara las dos. Único dentro de la familia, no entre familias. Previene: dos «Zero» en la misma familia y un nombre que el PDF
 * no puede dibujar.
 */
export const LARGO_MAXIMO_DEL_NOMBRE_EN_LA_FAMILIA = 55;

export function nombreEnLaFamiliaDesdeTexto(
  texto: string,
): Resultado<string, MotivoDeTextoInvalido> {
  return textoDeUnaLineaDesdeTexto(texto, {
    maximo: LARGO_MAXIMO_DEL_NOMBRE_EN_LA_FAMILIA,
    exigirUnaLetra: true,
    conSignosDeCatalogo: true,
  });
}

/** La clave con la que se compara un nombre dentro de la familia: la misma de los nombres de producto. */
export const claveDelNombreEnLaFamilia = claveDeNombre;
