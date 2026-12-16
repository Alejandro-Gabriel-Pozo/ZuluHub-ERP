import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { EstiloDeMarca } from "../../../ui/componentes/EstiloDeMarca";
import { PantallaDelPortalPublico } from "../../../ui/plantillas/portal-publico/PantallaDelPortalPublico";
import { ListaDeCartasDeLaRaiz } from "../../../ui/plantillas/vidriera/ListaDeCartasDeLaRaiz";
import { PlantillaNeutra } from "../../../ui/plantillas/PlantillaNeutra";
import { METADATOS_DE_CARTA_NO_DISPONIBLE } from "../../../servidor/metadatos-de-carta";
import { exigirPuerta, nonceDelPedido } from "../../../servidor/pedido";
import {
  codigoDelPortalDeLaRaiz,
  metadatosDelPortal,
  portalParaLaPantalla,
  rutaPublicaDelPortal,
} from "../../../servidor/portal-publico";
import { esHostDedicado } from "../../../../../src/capacidades/experiencia/puerta";
import { rutaPublicaDeLaCarta } from "../../../../../src/capacidades/experiencia/vidriera/ruta-publica";
import { cartasDeLaRaiz } from "../../../servidor/vidriera";

/**
 * La raíz NUNCA se indexa por defecto (DEC-CAT-069): `noindex` para la lista de cartas, la 404 neutra, el host compartido, el que no es producción y cualquier error. Solo la rama que dibuja el portal de un
 * host DEDICADO lo cambia a `index` (si el host es indexable), con la canónica `/`. La cabecera `X-Robots-Tag` no decide en `/` (no sabe qué hay): decide esta etiqueta.
 */
export async function generateMetadata(): Promise<Metadata> {
  const puerta = await exigirPuerta("CARTA");
  if (!esHostDedicado(puerta.duenio)) return METADATOS_DE_CARTA_NO_DISPONIBLE;
  const codigo = await codigoDelPortalDeLaRaiz(puerta);
  if (codigo === null) return METADATOS_DE_CARTA_NO_DISPONIBLE;
  const portal = await portalParaLaPantalla(puerta, codigo);
  if (portal === null) return METADATOS_DE_CARTA_NO_DISPONIBLE;
  return metadatosDelPortal(puerta, portal, rutaPublicaDelPortal(puerta, codigo));
}

export default async function RaizDeLaCarta() {
  const puerta = await exigirPuerta("CARTA");
  // El portal manda sobre la lista de cartas (dueño, 01/12/2026): si el host tiene UN portal que se sirve, la raíz va a él (307, temporal: mañana puede haber otro).
  const portal = await codigoDelPortalDeLaRaiz(puerta);
  if (portal !== null) {
    if (!esHostDedicado(puerta.duenio)) redirect(rutaPublicaDelPortal(puerta, portal));
    const delPortal = await portalParaLaPantalla(puerta, portal);
    if (delPortal === null) notFound();
    return (
      <>
        <EstiloDeMarca css={delPortal.vista.css} nonce={await nonceDelPedido()} />
        <PantallaDelPortalPublico vista={delPortal.vista} />
      </>
    );
  }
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
