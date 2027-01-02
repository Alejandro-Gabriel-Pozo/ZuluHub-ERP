import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PantallaDelSitioPublico } from "../../../ui/plantillas/sitio-publico/PantallaDelSitioPublico";
import { exigirPuerta } from "../../../servidor/pedido";
import {
  metadatosDelSitio,
  sitioParaLaPantalla,
  textosDeLasPaginasDelSitio,
} from "../../../servidor/sitio-publico";

export async function generateMetadata(): Promise<Metadata> {
  return metadatosDelSitio(await exigirPuerta("SITIO"));
}

export default async function PaginaDelSitio() {
  const vista = await sitioParaLaPantalla(await exigirPuerta("SITIO"));
  if (vista === null) notFound();
  return (
    <PantallaDelSitioPublico
      vista={vista}
      enlaceAlAlojamiento={textosDeLasPaginasDelSitio().verAlojamiento}
    />
  );
}
