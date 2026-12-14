import { respuestaDeRobots } from "../../../../servidor/buscadores";

// `/robots.txt` del host (DEC-CAT-048): la puerta lo reescribe acá según la superficie del host. Lo decide la única regla de indexación; lo que no se indexa, `Disallow: /`.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(): Promise<Response> {
  return respuestaDeRobots("LANDING");
}
