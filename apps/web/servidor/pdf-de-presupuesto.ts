import "server-only";
import { obtenerElPdfDePresupuesto } from "../../../src/composicion/presupuestos-web";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import { web } from "./composicion";
import { dependenciasDeSesion } from "./sesion";

/** El PDF de un presupuesto para su ruta de descarga. El permiso, el módulo y la sucursal los decide la consulta. Aparte de `presupuestos.ts` para no arrastrar componentes de navegador. */
export const pdfDelPresupuesto = (contexto: ContextoOperativo, id: string) =>
  obtenerElPdfDePresupuesto(
    {
      casosDeUso: web.casosDeUsoDePresupuestos,
      consultas: web.consultasDePresupuestos,
      respuesta: dependenciasDeSesion.respuesta,
    },
    contexto,
    id,
  );
