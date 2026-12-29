import type { ErrorPublico } from "../../../../src/capacidades/experiencia/respuesta";
import { formatearImporteSinCortes } from "./formato-fiscal";

/** Los importes de un rechazo llegan como texto decimal y se muestran como el resto de la pantalla. */
export const conImportesDeLaPantalla = (error: ErrorPublico): ErrorPublico =>
  error.parametros === undefined
    ? error
    : {
        ...error,
        parametros: Object.fromEntries(
          Object.entries(error.parametros).map(([nombre, v]) => [
            nombre,
            formatearImporteSinCortes(v),
          ]),
        ),
      };
