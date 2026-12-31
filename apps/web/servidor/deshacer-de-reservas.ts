import "server-only";
import type { ErrorPublico } from "../../../src/capacidades/experiencia/respuesta";
import type { ClaveAccion } from "../../../src/capacidades/modulos/catalogo";
import type { ClaveDeTexto } from "../../../src/capacidades/vocabulario/catalogo";
import { claveDelNombreDeLaAccion } from "../../../src/capacidades/vocabulario/nombre-de-la-accion";
import { texto } from "../../../src/capacidades/vocabulario/vocabulario";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import {
  deshacerElCambioDeLaEstadia,
  PERMISO_DE_LO_DESHECHO,
} from "../../../src/composicion/deshacer-web";
import { RUTA_DE_CALENDARIO, RUTA_DE_RESERVA } from "../ui/plantillas/reservas/rutas-de-reservas";
import type { ResultadoDeAccion } from "./acciones";
import { errorConElPermisoQueFalta, permisosDeLaPersona } from "./permisos-de-la-persona";
import { dependencias, enLaSucursal } from "./reservas";

/** Lo que hace falta para anular cada cosa que traba deshacer una entrada: el consumo, desde su ticket; el cobro, desde la cuenta. */
const PARA_ANULAR: Readonly<Partial<Record<string, readonly ClaveAccion[]>>> = {
  RESERVAS_DESHACER_CON_CONSUMOS: ["tickets.corregir", "consumos.anular"],
  RESERVAS_DESHACER_CON_PAGOS: ["folios.ver", "movimientos_caja.anular", "devoluciones.registrar"],
};

/** A quien no puede anularlo, el rechazo le dice a quién pedírselo (DEC-PAN-138); si puede o no se leyeron sus permisos, sale como llegó. */
async function conQuienLoAnula(
  contexto: ContextoOperativo,
  error: ErrorPublico,
): Promise<ErrorPublico> {
  const necesarios = PARA_ANULAR[error.codigo];
  if (necesarios === undefined) return error;
  const permisos = await permisosDeLaPersona(contexto);
  const falta =
    permisos === null ? undefined : necesarios.find((a) => !permisos.acciones.includes(a));
  if (falta === undefined) return error;
  return {
    ...error,
    clave: `${error.clave}_sin_permiso` as ErrorPublico["clave"],
    parametros: { permiso: texto({}, claveDelNombreDeLaAccion(falta) as ClaveDeTexto) },
  };
}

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
            error: await errorConElPermisoQueFalta(
              contexto,
              await conQuienLoAnula(contexto, r.error),
              ["estadias.ver", ...(propio === null ? [] : [propio]), "estadias.deshacer"],
            ),
          };
    },
    [RUTA_DE_RESERVA, RUTA_DE_CALENDARIO],
  );
}
