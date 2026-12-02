import { err, ok, type Resultado } from "../resultado/resultado";

/**
 * FICHA DEL DATO: NOMBRE DE LA DIRECCIÓN DE LA CARTA (DEC-CAT-017). La empresa puede elegir cómo termina la dirección de su carta en línea: `https://<host>/<nombre>`, además del código de siempre
 * (que no cambia nunca y sigue andando). Forma: minúsculas, dígitos y guiones sueltos (nunca al principio, al final ni dobles), de 3 a 21 caracteres. 21 es uno menos que el código más corto (22, `datos-de-carta-publica.ts`):
 * un nombre nunca se confunde con un código, y la web decide por el largo si lo que llega en la ruta es un nombre o un código. Una lista cerrada de nombres reservados (las rutas fijas de la web) no se puede elegir.
 * Lo que la forma ya excluye no se repite en la lista: `s` (muy corto), `_next`, `favicon.ico`, `robots.txt` y `sitemap.xml` (guion bajo y punto). La base copia la forma y la lista en `nombre_de_direccion_valido` (0123)
 * y una prueba falla si difieren. Es único por marca (la marca es la dueña del host compartido): lo impone la base. Costo de revertir un tope o un reservado: cambiar la constante y la función de la base.
 */
export const LARGO_MINIMO_DEL_NOMBRE_DE_DIRECCION = 3;
export const LARGO_MAXIMO_DEL_NOMBRE_DE_DIRECCION = 21;

/** Las rutas fijas de la web de la carta: `portal`, `api`, las carpetas de `/s` (`app`, `carta`, `landing`, `neutra`) y `404`. */
export const NOMBRES_RESERVADOS_DE_DIRECCION: readonly string[] = [
  "portal",
  "api",
  "app",
  "carta",
  "landing",
  "neutra",
  "404",
];

const FORMA_DEL_NOMBRE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export type MotivoDeNombreDeDireccion = "NOMBRE_DE_DIRECCION_INVALIDO";

/** ¿Lo que llegó en la ruta tiene el largo y la forma de un nombre (y por lo tanto NO es un código)? No dice si existe. */
export function tieneFormaDeNombreDeDireccion(texto: string): boolean {
  return (
    texto.length >= LARGO_MINIMO_DEL_NOMBRE_DE_DIRECCION &&
    texto.length <= LARGO_MAXIMO_DEL_NOMBRE_DE_DIRECCION &&
    FORMA_DEL_NOMBRE.test(texto)
  );
}

/** Quita los espacios de los bordes y pasa a minúsculas (lo único que se corrige); el resto tiene que cumplir la forma y no ser un reservado. */
export function nombreDeDireccionDesdeTexto(
  texto: string,
): Resultado<string, MotivoDeNombreDeDireccion> {
  const nombre = texto.trim().toLowerCase();
  if (!tieneFormaDeNombreDeDireccion(nombre) || NOMBRES_RESERVADOS_DE_DIRECCION.includes(nombre))
    return err("NOMBRE_DE_DIRECCION_INVALIDO");
  return ok(nombre);
}
