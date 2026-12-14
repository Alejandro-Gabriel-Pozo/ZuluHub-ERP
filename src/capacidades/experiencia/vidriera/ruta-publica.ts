import { nombreDeDireccionDesdeTexto } from "../../../primitivas/texto/nombre-de-direccion-de-carta";

/**
 * LA dirección pública de una carta en su host (DEC-CAT-052): `/<nombre de dirección>` si la carta tiene uno vigente (DEC-CAT-017), y si no `/<código>`. UN lugar: la usan la canónica y `og:url`, el
 * `sitemap.xml`, la lista de la raíz y los enlaces del portal. El código sigue funcionando siempre (el QR impreso) y su página apunta la canónica acá.
 * Lista de permitidos: el nombre se usa solo si es exactamente un nombre válido (forma, largo y no reservado, sin corregir nada); cualquier otro valor cae al código. El nombre viene de la MISMA fila de
 * la carta leída con la puerta del host (único por marca), así que nunca es el de otra carta ni de otra marca.
 * Los recursos de la carta (logo, portada, fotos y la página de cada plato) siguen colgando del código: sus rutas solo aceptan el código.
 */
export function rutaPublicaDeLaCarta(
  carta: Readonly<{ codigo: string; nombreDeDireccion: string | null }>,
): string {
  const { nombreDeDireccion } = carta;
  if (nombreDeDireccion !== null) {
    const valido = nombreDeDireccionDesdeTexto(nombreDeDireccion);
    if (valido.ok && valido.valor === nombreDeDireccion) return `/${nombreDeDireccion}`;
  }
  return `/${encodeURIComponent(carta.codigo)}`;
}
