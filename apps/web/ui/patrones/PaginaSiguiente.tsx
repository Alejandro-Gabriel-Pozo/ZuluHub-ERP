import { EnlaceDeAccion } from "../componentes/EnlaceDeAccion";
import type { EnlaceDePaginaSiguiente } from "./paginacion-por-cursor";

/** El enlace «Página siguiente» al pie de una lista paginada por cursor. Sin enlace (última página) no dibuja nada. Una sola copia de lo que repetían las listas de compras, facturas y recepciones. */
export function PaginaSiguiente({ enlace }: Readonly<{ enlace: EnlaceDePaginaSiguiente }>) {
  if (enlace === null) return null;
  return (
    <EnlaceDeAccion href={enlace.href} variante="secundaria">
      {enlace.texto}
    </EnlaceDeAccion>
  );
}
