import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import { idDerivado } from "./conjunto-de-opciones";
import { leerElPedidoDeDesvincular, leerElPedidoDeVincular } from "./entradas-de-tarifas";
import { accionDeReservas, traducirErrorDeTarifas } from "./errores-de-reservas";
import { esDeLaSucursal, type DependenciasDeTarifasWeb } from "./tarifas-web";

/** «Vincular sucursales» y «Desvincular» desde la ficha de una tarifa (maqueta aprobada, DEC-RES-077). El permiso y el alcance los decide cada caso de uso. */

/**
 * Lo que un «Vincular» puede encontrar distinto de lo que mostraba la ventana (otra persona vinculó antes, cambió la tarifa o una asignación): se pide volver a abrirla, que ya lo muestra.
 */
const CAMBIARON_LOS_DATOS = new Set(["DESTINOS_INVALIDOS", "TIPOS_SIN_ASIGNAR"]);
const traducirAlVincular = (error: unknown): unknown =>
  typeof error === "string" && CAMBIARON_LOS_DATOS.has(error)
    ? { codigo: "RESERVAS_TARIFA_CAMBIO" }
    : traducirErrorDeTarifas(error);

/** Vincula las sucursales elegidas. Los ids salen de la clave de la vista y del orden de las sucursales: repetir el mismo envío no crea nada nuevo. */
export function vincularLasSucursales(
  d: DependenciasDeTarifasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ yaExistia: boolean }>>> {
  return accionDeReservas(
    d.respuesta,
    sucursalId,
    crudo,
    leerElPedidoDeVincular,
    async (p) =>
      (await esDeLaSucursal(d, contexto, sucursalId, p.tarifaId))
        ? d.casosDeUso().vincularTarifa(contexto, {
            tarifaId: p.tarifaId,
            versionEsperada: p.versionEsperada,
            compartidaId: p.claveDeCreacion,
            destinos: [...p.sucursales].sort().map((destino, posicion) => ({
              sucursalId: destino,
              tarifaId: idDerivado(p.claveDeCreacion, posicion),
            })),
          })
        : null,
    (s) => ({ yaExistia: s.yaExistia }),
    traducirAlVincular,
  );
}

/** Desvincula la tarifa de una de las sucursales (la de trabajo u otra del grupo), desde la ficha de la de trabajo. Repetirlo es éxito sin escribir. */
export function desvincularLaSucursal(
  d: DependenciasDeTarifasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ yaEstaba: boolean }>>> {
  return accionDeReservas(
    d.respuesta,
    sucursalId,
    crudo,
    leerElPedidoDeDesvincular,
    async (p) =>
      (await esDeLaSucursal(d, contexto, sucursalId, p.tarifaId))
        ? d.casosDeUso().desvincularTarifa(contexto, {
            tarifaId: p.miembroId,
            versionEsperada: p.versionEsperada,
          })
        : null,
    (s) => ({ yaEstaba: s.yaEstaba }),
    traducirErrorDeTarifas,
  );
}
