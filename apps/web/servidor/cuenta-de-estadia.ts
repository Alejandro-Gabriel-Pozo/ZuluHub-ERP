import "server-only";
import { revalidatePath } from "next/cache";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import {
  anularElCobroDeLaEstadia,
  type DependenciasDeAnularElCobroWeb,
} from "../../../src/composicion/anular-cobro-de-la-estadia-web";
import {
  pasarLasNochesALaCuenta,
  verLaCuentaDeLaEstadia,
  type CuentaDeEstadiaParaLaPantalla,
  type DependenciasDeCuentaDeEstadiaWeb,
} from "../../../src/composicion/cuenta-de-estadia-web";
import { RUTA_DE_LA_CUENTA, RUTA_DE_RESERVA } from "../ui/plantillas/reservas/rutas-de-reservas";
import type { ResultadoDeAccion } from "./acciones";
import { conLaEmpresa } from "./con-la-empresa";
import { errorConElPermisoQueFalta } from "./permisos-de-la-persona";
import { web } from "./composicion";
import { dependencias, enLaSucursal, sucursalDeTrabajo } from "./reservas";

/** El servidor de «Cuenta de la estadía». La empresa y la persona las pone `conLaEmpresa`; la sucursal, la del dispositivo. De la dirección solo viene el id de la estadía. */
const deLaCuenta: DependenciasDeCuentaDeEstadiaWeb = {
  ...dependencias,
  consultasDeVentas: web.consultasDeVentas,
};

const deAnular: DependenciasDeAnularElCobroWeb = {
  ...dependencias,
  anulacion: web.anulacionDeCobroDeReservas,
};

export async function cargarLaCuentaDeLaEstadia(
  contexto: ContextoOperativo,
  estadiaId: string,
): Promise<Respuesta<CuentaDeEstadiaParaLaPantalla>> {
  const sucursal = await sucursalDeTrabajo(contexto);
  return sucursal.ok
    ? verLaCuentaDeLaEstadia(deLaCuenta, contexto, sucursal.dato, estadiaId)
    : sucursal;
}

/** La clave del envío y las noches las ligó la página: repetir el envío es inocuo. */
export function pasarLasNochesDeLaEstadia(
  estadiaId: string,
  clave: string,
  renglonIds: readonly string[],
): Promise<ResultadoDeAccion> {
  return enLaSucursal(
    (contexto, sucursalId) =>
      pasarLasNochesALaCuenta(deLaCuenta, contexto, sucursalId, { estadiaId, clave, renglonIds }),
    [RUTA_DE_LA_CUENTA, RUTA_DE_RESERVA],
  );
}

/** La estadía, el cobro y la clave los ligó la página; del formulario solo viene el motivo. */
export function anularLaSenaDeLaEstadia(
  estadiaId: string,
  cobroId: string,
  claveIdempotencia: string,
  motivo: string,
): Promise<Respuesta<Readonly<{ yaEstaba: boolean }>>> {
  return conLaEmpresa(async (contexto) => {
    const sucursal = await sucursalDeTrabajo(contexto);
    if (!sucursal.ok) return sucursal;
    const hecho = await anularElCobroDeLaEstadia(deAnular, contexto, sucursal.dato, {
      estadiaId,
      cobroId,
      claveIdempotencia,
      motivo,
    });
    if (hecho.ok) {
      revalidatePath(RUTA_DE_LA_CUENTA);
      revalidatePath(RUTA_DE_RESERVA);
      return hecho;
    }
    return {
      ok: false,
      error: await errorConElPermisoQueFalta(contexto, hecho.error, [
        "movimientos_caja.anular",
        "devoluciones.registrar",
      ]),
    };
  });
}
