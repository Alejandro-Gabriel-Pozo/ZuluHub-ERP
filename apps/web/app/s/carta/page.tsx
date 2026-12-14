import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { ListaDeCartasDeLaRaiz } from "../../../ui/plantillas/vidriera/ListaDeCartasDeLaRaiz";
import { PlantillaNeutra } from "../../../ui/plantillas/PlantillaNeutra";
import { METADATOS_DE_CARTA_NO_DISPONIBLE } from "../../../servidor/metadatos-de-carta";
import { exigirPuerta } from "../../../servidor/pedido";
import { codigoDelPortalDeLaRaiz, rutaPublicaDelPortal } from "../../../servidor/portal-publico";
import { rutaPublicaDeLaCarta } from "../../../../../src/capacidades/experiencia/vidriera/ruta-publica";
import { cartasDeLaRaiz } from "../../../servidor/vidriera";

// La raíz no se indexa en ningún caso (redirige al portal o a la carta, que son las que se indexan en un dominio propio, DEC-CAT-050): los mismos metadatos que la carta que no está.
export const metadata: Metadata = METADATOS_DE_CARTA_NO_DISPONIBLE;

/**
 * `/` en un host de carta (P3 del dominio propio). Con el alcance de la puerta (S2, H-DOM-1; nunca un dato del navegador):
 *  - UN portal que se sirve en el host (las empresas de la marca del host o, si es dedicado, la de la empresa): redirección 307 a `/portal/<código>`; MANDA sobre lo que sigue;
 *  - UNA carta en línea de la empresa dueña del host: redirección 307 a `/<código>` (temporal: mañana puede haber otra);
 *  - VARIAS: la lista, con el nombre, el rubro y el lugar de cada una;
 *  - NINGUNA, o un host compartido (dueño: la marca): la 404 neutra de siempre. El host compartido no lista cartas ajenas.
 */
export default async function RaizDeLaCarta() {
  const puerta = await exigirPuerta("CARTA");
  // El portal manda sobre la lista de cartas (dueño, 01/12/2026): si el host tiene UN portal que se sirve, la raíz va a él (307, temporal: mañana puede haber otro).
  const portal = await codigoDelPortalDeLaRaiz(puerta);
  if (portal !== null) redirect(rutaPublicaDelPortal(portal));
  const cartas = await cartasDeLaRaiz(puerta);
  const [unica] = cartas;
  if (unica === undefined) notFound();
  if (cartas.length === 1) redirect(rutaPublicaDeLaCarta(unica));
  return (
    <PlantillaNeutra titulo={puerta.marca.nombre}>
      <ListaDeCartasDeLaRaiz cartas={cartas} rutaDe={rutaPublicaDeLaCarta} />
    </PlantillaNeutra>
  );
}
