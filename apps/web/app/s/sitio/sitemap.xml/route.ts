import { respuestaDelMapaDelSitio } from "../../../../servidor/buscadores";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(): Promise<Response> {
  return respuestaDelMapaDelSitio();
}
