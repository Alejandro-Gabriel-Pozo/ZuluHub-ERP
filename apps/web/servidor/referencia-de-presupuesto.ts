import "server-only";
import { obtenerElArchivoDeReferencia } from "../../../src/composicion/presupuestos-web";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import { web } from "./composicion";
import { dependenciasDeSesion } from "./sesion";

/** El archivo de una orden de compra o expediente para su ruta de descarga. El permiso, el módulo y la sucursal los decide la consulta. */
export const archivoDeReferencia = (
  contexto: ContextoOperativo,
  presupuestoId: string,
  clase: string,
) =>
  obtenerElArchivoDeReferencia(
    {
      casosDeUso: web.casosDeUsoDePresupuestos,
      consultas: web.consultasDePresupuestos,
      respuesta: dependenciasDeSesion.respuesta,
    },
    contexto,
    { presupuestoId, clase },
  );
