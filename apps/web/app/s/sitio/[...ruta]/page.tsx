import { notFound } from "next/navigation";
import { exigirPuerta } from "../../../../servidor/pedido";

export default async function RutaQueElSitioNoTiene() {
  await exigirPuerta("SITIO");
  notFound();
}
