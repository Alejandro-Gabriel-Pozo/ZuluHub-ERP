import "server-only";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import {
  pasarLasNochesALaCuenta,
  verLaCuentaDeLaEstadia,
  type CuentaDeEstadiaParaLaPantalla,
  type DependenciasDeCuentaDeEstadiaWeb,
} from "../../../src/composicion/cuenta-de-estadia-web";
import { RUTA_DE_LA_CUENTA, RUTA_DE_RESERVA } from "../ui/plantillas/reservas/rutas-de-reservas";
import type { ResultadoDeAccion } from "./acciones";
import { web } from "./composicion";
import { dependencias, enLaSucursal, sucursalDeTrabajo } from "./reservas";

/** El servidor de «Cuenta de la estadía». La empresa y la persona las pone `conLaEmpresa`; la sucursal, la del dispositivo. De la dirección solo viene el id de la estadía. */
const deLaCuenta: DependenciasDeCuentaDeEstadiaWeb = {
  ...dependencias,
  consultasDeVentas: web.consultasDeVentas,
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
