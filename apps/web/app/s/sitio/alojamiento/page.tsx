import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PantallaDeAlojamiento } from "../../../../ui/plantillas/sitio-publico/PantallaDelSitioPublico";
import { exigirPuerta } from "../../../../servidor/pedido";
import {
  metadatosDelSitio,
  sitioParaLaPantalla,
  textosDeLasPaginasDelSitio,
} from "../../../../servidor/sitio-publico";

export async function generateMetadata(): Promise<Metadata> {
  return metadatosDelSitio(await exigirPuerta("SITIO"), "/alojamiento");
}

// `/alojamiento`: apagado, sin módulo de Reservas o sin nada que mostrar es la página neutra.
export default async function PaginaDeAlojamiento() {
  const vista = await sitioParaLaPantalla(await exigirPuerta("SITIO"));
  if (vista === null || vista.alojamiento.length === 0) notFound();
  return <PantallaDeAlojamiento vista={vista} titulo={textosDeLasPaginasDelSitio().alojamiento} />;
}
