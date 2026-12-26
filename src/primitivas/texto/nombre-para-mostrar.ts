import { err, ok, type Resultado } from "../resultado/resultado";
import { textoDeUnaLineaDesdeTexto, type MotivoDeTextoInvalido } from "./texto-de-una-linea";

/**
 * FICHA DEL DATO: NOMBRE PARA MOSTRAR de un usuario en una empresa (pedido del dueño del 25/12/2026: se usa en «Atiende» y en los informes). Vive en la membresía (`membresia.nombre_para_mostrar`,
 * 0291), no en la persona, que es global.
 *
 *  - Opcional: vacío (o solo blancos) es «sin nombre» y se guarda `NULL`, nunca un texto vacío.
 *  - Forma: lista de PERMITIDOS de `texto-de-una-linea` (sin caracteres de control; extremos recortados, espacios repetidos a uno, NFC) con al menos una letra.
 *  - Largo: de 1 a 40 caracteres. SUPUESTO (DEC-IDE-018): el dueño no fijó el tope; se eligió corto porque va en papeles angostos, y subirlo después es cambiar la constante y el CHECK.
 *  - Único: no.
 *  - La base repite la regla (`membresia_nombre_para_mostrar_ck`); una prueba de integración las compara carácter por carácter.
 */
export const LARGO_MAXIMO_DEL_NOMBRE_PARA_MOSTRAR = 40;

export function nombreParaMostrarDesdeTexto(
  texto: string,
): Resultado<string | null, Exclude<MotivoDeTextoInvalido, "VACIO">> {
  const r = textoDeUnaLineaDesdeTexto(texto, {
    maximo: LARGO_MAXIMO_DEL_NOMBRE_PARA_MOSTRAR,
    exigirUnaLetra: true,
  });
  if (r.ok) return r;
  return r.error === "VACIO" ? ok(null) : err(r.error);
}
