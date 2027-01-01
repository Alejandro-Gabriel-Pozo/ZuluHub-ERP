import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";

/**
 * FICHA DEL DATO: NOMBRE DE UN PERFIL DE RUBRO («Barbería», «Bar & Café»; 0450). Lo carga solo la plataforma. De 1 a 60
 * caracteres de la lista de PERMITIDOS (letras del castellano, números, espacio y `+ & -`) y empieza con letra o número.
 * La base repite la MISMA regla (`perfil_de_rubro_nombre_ck`) y `rubros-perfil-por-empresa.test.ts` compara las dos.
 */
export const LARGO_MAXIMO_DEL_NOMBRE_DE_PERFIL = 60;

const INICIAL = "A-Za-z0-9ÁÉÍÓÚÜÑáéíóúüñ";
const PERMITIDO = new RegExp(
  `^[${INICIAL}][${INICIAL} +&-]{0,${String(LARGO_MAXIMO_DEL_NOMBRE_DE_PERFIL - 1)}}$`,
  "u",
);

export function nombreDePerfilDesdeTexto(texto: string): Resultado<string, "NOMBRE_INVALIDO"> {
  return PERMITIDO.test(texto) ? ok(texto) : err("NOMBRE_INVALIDO");
}
