import { atenderElReporteDeCsp } from "../../../../servidor/rutas-de-sistema";

// El navegador de cualquier visitante de la consola, sin sesión. El detalle de cada violación queda solo en el
// registro del servidor (nivel warning); acá nunca hay cuerpo que devolver.

// Nunca se cachea ni se genera al compilar.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = atenderElReporteDeCsp;
