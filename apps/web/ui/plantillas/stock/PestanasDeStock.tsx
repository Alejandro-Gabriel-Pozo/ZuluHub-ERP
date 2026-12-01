import { PestanasDeSeccion } from "../../patrones/PestanasDeSeccion";
import type { PestanaDeStock } from "./rutas-de-stock";

/** Las pestañas de Stock (maqueta `stock.html`, 09/11/2026): Existencias, Movimientos, Conteo, Depósitos y Lotes. */
export function PestanasDeStock({ pestanas }: Readonly<{ pestanas: readonly PestanaDeStock[] }>) {
  return <PestanasDeSeccion pestanas={pestanas} />;
}
