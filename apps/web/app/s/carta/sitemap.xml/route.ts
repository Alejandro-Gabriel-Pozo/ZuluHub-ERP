import { respuestaDelMapa } from "../../../../servidor/buscadores";

// `/sitemap.xml` del host de carta (DEC-CAT-048): el portal y las cartas en línea de la empresa dueña del host, solo si el host se indexa; si no, 404 neutro.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(): Promise<Response> {
  return respuestaDelMapa();
}
