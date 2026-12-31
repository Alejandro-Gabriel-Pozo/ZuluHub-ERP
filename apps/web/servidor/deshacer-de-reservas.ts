import "server-only";
import {
  deshacerElCambioDeLaEstadia,
  PERMISO_DE_LO_DESHECHO,
} from "../../../src/composicion/deshacer-web";
import { RUTA_DE_CALENDARIO, RUTA_DE_RESERVA } from "../ui/plantillas/reservas/rutas-de-reservas";
import type { ResultadoDeAccion } from "./acciones";
import { errorConElPermisoQueFalta } from "./permisos-de-la-persona";
import { dependencias, enLaSucursal } from "./reservas";

/** El servidor de «Deshacer» (ficha de la reserva). Un rechazo por permiso dice cuál falta. */
export function deshacerElCambioDeReservas(
  estadiaId: string,
  versionEsperada: number,
  clave: string,
  estado: keyof typeof PERMISO_DE_LO_DESHECHO,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  const motivo = datos.get("motivo");
  return enLaSucursal(
    async (contexto, sucursalId) => {
      const r = await deshacerElCambioDeLaEstadia(dependencias, contexto, sucursalId, {
        clave,
        estadiaId,
        versionEsperada,
        motivo: typeof motivo === "string" ? motivo : "",
      });
      const propio = PERMISO_DE_LO_DESHECHO[estado];
      return r.ok
        ? r
        : {
            ok: false,
            error: await errorConElPermisoQueFalta(contexto, r.error, [
              "estadias.ver",
              ...(propio === null ? [] : [propio]),
              "estadias.deshacer",
            ]),
          };
    },
    [RUTA_DE_RESERVA, RUTA_DE_CALENDARIO],
  );
}
