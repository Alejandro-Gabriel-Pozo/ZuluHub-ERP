import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PlantillaDeVidriera } from "../../../../ui/plantillas/vidriera/PlantillaDeVidriera.cliente";
import { codigoDeLaCartaDeLaRuta, vidrieraParaLaPantalla } from "../../../../servidor/vidriera";
import {
  METADATOS_DE_CARTA_NO_DISPONIBLE,
  metadatosDeLaCarta,
} from "../../../../servidor/metadatos-de-carta";
import {
  ahorroDeDatosDelPedido,
  exigirPuerta,
  nonceDelPedido,
  puertaEsIndexable,
} from "../../../../servidor/pedido";
import {
  datosEstructuradosDeLaCarta,
  jsonParaEtiqueta,
} from "../../../../../../src/capacidades/experiencia/vidriera/datos-estructurados";
import { DatosEstructurados } from "../../../../ui/componentes/DatosEstructurados";
import { cssDelTemaDeLaCarta } from "../../../../../../src/capacidades/experiencia/vidriera/tema-de-la-carta";
import { EnlaceAlPortal } from "../../../../ui/plantillas/portal-publico/EnlaceAlPortal";
import { enlaceAlPortalDeLaCarta } from "../../../../servidor/portal-publico";
import { EstiloDeMarca } from "../../../../ui/componentes/EstiloDeMarca";

type Props = Readonly<{ params: Promise<{ codigo: string }> }>;

// Título, descripción, canónica, Open Graph y `robots` los arma `metadatosDeLaCarta` (C3): ningún texto ni regla de indexación escritos acá.
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  // S2 y H-DOM-1: la carta se busca en la marca y en el dueño de ESTE host (la puerta entera); en un host que no es de carta, la neutra.
  const puerta = await exigirPuerta("CARTA");
  // El primer tramo puede ser el nombre elegido de la dirección (DEC-CAT-017) o el código.
  const codigo = await codigoDeLaCartaDeLaRuta(puerta, (await params).codigo);
  const vidriera = codigo === null ? null : await vidrieraParaLaPantalla(puerta, codigo);
  if (vidriera === null) return METADATOS_DE_CARTA_NO_DISPONIBLE;
  const { nombre, rubro, lugar } = vidriera.vista;
  // La canónica es la dirección pública de la carta (DEC-CAT-052): `/<nombre>` si lo tiene, aunque se haya entrado por el código.
  return metadatosDeLaCarta(puerta, { tipo: "CARTA", nombre, rubro, lugar }, vidriera.rutaPublica);
}

export default async function PaginaDeLaVidriera({ params }: Props) {
  const puerta = await exigirPuerta("CARTA");
  const codigo = await codigoDeLaCartaDeLaRuta(puerta, (await params).codigo);
  if (codigo === null) notFound();
  // «← PORTAL»: solo si la empresa de esta carta tiene un portal que se sirve (la misma regla que la visita al portal). Se lee a la par de la carta: son independientes, y en serie sumaban una
  // consulta más a la espera de cada visita (medido el 14/12/2026). Si la carta no está, el enlace se descarta sin mostrarse.
  const [vidriera, alPortal] = await Promise.all([
    vidrieraParaLaPantalla(puerta, codigo, await ahorroDeDatosDelPedido()),
    enlaceAlPortalDeLaCarta(puerta, codigo),
  ]);
  if (vidriera === null) notFound();
  const { tema } = vidriera.vista.identidad;
  const nonce = await nonceDelPedido();
  return (
    <>
      {/* Los datos estructurados (DEC-CAT-050) solo en una carta que se indexa: la misma regla que `robots` y `X-Robots-Tag`. */}
      {puertaEsIndexable(puerta) ? (
        <DatosEstructurados
          json={jsonParaEtiqueta(datosEstructuradosDeLaCarta(vidriera.vista))}
          nonce={nonce}
        />
      ) : null}
      {/* El Libro, cuando se monta, cubre la pantalla y dibuja su propia barra «← PORTAL» (`alPortal`); este enlace es el de la Lista y el de antes de hidratar. */}
      {alPortal === null ? null : <EnlaceAlPortal href={alPortal.href} texto={alPortal.texto} />}
      <EstiloDeMarca css={tema === null ? "" : cssDelTemaDeLaCarta(tema)} nonce={nonce} />
      <PlantillaDeVidriera vista={vidriera.vista} textos={vidriera.textos} alPortal={alPortal} />
    </>
  );
}
