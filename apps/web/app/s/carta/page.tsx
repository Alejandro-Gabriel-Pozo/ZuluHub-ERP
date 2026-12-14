import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { ListaDeCartasDeLaRaiz } from "../../../ui/plantillas/vidriera/ListaDeCartasDeLaRaiz";
import { PlantillaNeutra } from "../../../ui/plantillas/PlantillaNeutra";
import { METADATOS_DE_CARTA_NO_DISPONIBLE } from "../../../servidor/metadatos-de-carta";
import { exigirPuerta, nonceDelPedido } from "../../../servidor/pedido";
import {
  codigoDelPortalDeLaRaiz,
  metadatosDelPortal,
  portalParaLaPantalla,
} from "../../../servidor/portal-publico";
import { EstiloDeMarca } from "../../../ui/componentes/EstiloDeMarca";
import { PantallaDelPortalPublico } from "../../../ui/plantillas/portal-publico/PantallaDelPortalPublico";
import { rutaPublicaDeLaCarta } from "../../../../../src/capacidades/experiencia/vidriera/ruta-publica";
import { cartasDeLaRaiz } from "../../../servidor/vidriera";

/**
 * La raíz no se indexa en ningún caso (el encabezado `X-Robots-Tag: noindex` de la puerta lo dice igual: `/` no es una ruta indexable de la carta, `esRutaIndexableDeLaCarta`). Con un portal que se sirve,
 * la raíz lo MUESTRA y declara como canónica su dirección `/portal/<código>`, que es la que se indexa (DEC-CAT-050; #934 y #936 no cambian); sin portal, los mismos metadatos que la carta que no está.
 */
export async function generateMetadata(): Promise<Metadata> {
  const puerta = await exigirPuerta("CARTA");
  const codigo = await codigoDelPortalDeLaRaiz(puerta);
  const portal = codigo === null ? null : await portalParaLaPantalla(puerta, codigo);
  if (codigo === null || portal === null) return METADATOS_DE_CARTA_NO_DISPONIBLE;
  return { ...metadatosDelPortal(puerta, portal, codigo), robots: { index: false, follow: false } };
}

/**
 * `/` en un host de carta (P3 del dominio propio). Con el alcance de la puerta (S2, H-DOM-1; nunca un dato del navegador):
 *  - UN portal que se sirve en el host (las empresas de la marca del host o, si es dedicado, la de la empresa): la raíz MUESTRA ese portal, sin redirigir; MANDA sobre lo que sigue. Antes era un 307 a
 *    `/portal/<código>`: un viaje más de ida y vuelta (0,68 s medidos el 14/12/2026 en HDN) en cada escaneo del QR que apunta a la raíz;
 *  - UNA carta en línea de la empresa dueña del host: redirección 307 a `/<código>` (temporal: mañana puede haber otra);
 *  - VARIAS: la lista, con el nombre, el rubro y el lugar de cada una;
 *  - NINGUNA, o un host compartido (dueño: la marca): la 404 neutra de siempre. El host compartido no lista cartas ajenas.
 */
export default async function RaizDeLaCarta() {
  const puerta = await exigirPuerta("CARTA");
  // El portal manda sobre la lista de cartas (dueño, 01/12/2026): si el host tiene UN portal que se sirve, la raíz lo muestra (lo mismo que `/portal/<código>`, con la misma lectura y la misma puerta).
  const codigo = await codigoDelPortalDeLaRaiz(puerta);
  if (codigo !== null) {
    const portal = await portalParaLaPantalla(puerta, codigo);
    if (portal === null) notFound();
    return (
      <>
        <EstiloDeMarca css={portal.vista.css} nonce={await nonceDelPedido()} />
        <PantallaDelPortalPublico vista={portal.vista} />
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
