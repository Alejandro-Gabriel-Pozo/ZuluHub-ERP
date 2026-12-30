import { exigirSucursal } from "../../../capacidades/permisos/alcance";
import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { comprobarQueOpera } from "../../../contexto/estados";
import { sucursalId as aSucursalId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { cargarEstadosDeLaEmpresa } from "../../empresas/publico";
import { ES_UUID } from "../casos-de-uso/comun";
import type { DependenciasDeReservas } from "../casos-de-uso/contrato";
import type { ErrorDeReservas } from "../casos-de-uso/errores";
import type { PoliticaDeCancelacion } from "../persistencia/repositorio-de-politicas";
import { DECLARACIONES_DE_CONSULTAS_DE_RESERVAS as D } from "./declaraciones";

/** La política que toman hoy las reservas nuevas de una sucursal. Sin ninguna cargada, `politicaId: null` (rige la de fábrica). */
export type PoliticaVigente = Readonly<{
  politicaId: string | null;
  texto: string | null;
  tramos: PoliticaDeCancelacion["tramos"];
}>;

/** Guard `estadias.configurar_cancelacion` y la sucursal en el alcance de quien mira; la empresa sale del contexto. Solo lee. */
export function crearConsultaDePoliticaDeCancelacion(dependencias: DependenciasDeReservas) {
  return {
    verPoliticaDeCancelacion: async (
      contexto: ContextoOperativo,
      entrada: Readonly<{ sucursalId: string }>,
    ): Promise<Resultado<PoliticaVigente, ErrorDeReservas | ErrorDePersistencia>> => {
      if (typeof entrada.sucursalId !== "string" || !ES_UUID.test(entrada.sucursalId)) {
        return err("IDENTIFICADOR_INVALIDO");
      }
      return dependencias.transacciones.ejecutar(
        // Las versiones no cambian una vez cargadas: leer la última y sus tramos con «read committed» no mezcla dos.
        { contexto, aislamiento: "read committed", soloLectura: true },
        async (tx): Promise<Resultado<PoliticaVigente, ErrorDeReservas>> => {
          const permiso = await exigirAccion(
            dependencias.reglas,
            D.verPoliticaDeCancelacion.accion,
            () => tx.autorizacion.delActor(contexto),
          );
          if (!permiso.ok) return permiso;
          const opera = comprobarQueOpera(
            contexto.empresaId,
            await cargarEstadosDeLaEmpresa(tx, contexto.empresaId),
          );
          if (!opera.ok) return opera;
          const alcance = exigirSucursal(
            await tx.autorizacion.sucursalesDelActor(contexto),
            aSucursalId(entrada.sucursalId),
          );
          if (!alcance.ok) return alcance;
          const vigente = await tx.politicasDeCancelacion.vigente(
            contexto.empresaId,
            entrada.sucursalId,
          );
          return ok({
            politicaId: vigente?.id ?? null,
            texto: vigente?.texto ?? null,
            tramos: vigente?.tramos ?? [],
          });
        },
      );
    },
  };
}
