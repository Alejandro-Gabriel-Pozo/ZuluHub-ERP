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

/** El aviso de que lo que falta ya está en trámite, cuando lo dice la página y no un rechazo del servidor. */
export const errorDeNotaEnTramite = (importe: string): ErrorPublico =>
  conImportesDeLaPantalla({
    codigo: "FISCAL_NOTA_EN_TRAMITE",
    clave: "error.fiscal_nota_en_tramite",
    presentacion: "AVISO",
    parametros: { importe },
  });
