import { exigirSucursal } from "../../../capacidades/permisos/alcance";
import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { sucursalId as aSucursalId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import type { ClienteParecido } from "../../clientes/publico";
import { ES_UUID } from "../casos-de-uso/comun";
import type { DependenciasDeReservas } from "../casos-de-uso/contrato";
import type { ErrorDeReservas } from "../casos-de-uso/errores";
import { fichasParaElegirEnTx } from "../casos-de-uso/fichas-parecidas";
import { DECLARACIONES_DE_CONSULTAS_DE_RESERVAS as D } from "./declaraciones";

type R = Resultado<readonly ClienteParecido[], ErrorDeReservas | ErrorDePersistencia>;

/** Las fichas parecidas que la hoja de «Registrar cobro» ofrece (guard `reservas.registrar_cobro`; la sucursal en el alcance; además, ver clientes). Solo lee. */
export function crearConsultaDeFichasParecidas(dependencias: DependenciasDeReservas) {
  return {
    fichasParecidasParaCobrar: async (
      contexto: ContextoOperativo,
      entrada: Readonly<{ estadiaId: string }>,
    ): Promise<R> => {
      if (!ES_UUID.test(entrada.estadiaId)) return err("IDENTIFICADOR_INVALIDO");
      return dependencias.transacciones.ejecutar(
        { contexto, soloLectura: true },
        async (tx): Promise<R> => {
          const permiso = await exigirAccion(
            dependencias.reglas,
            D.fichasParecidasParaCobrar.accion,
            () => tx.autorizacion.delActor(contexto),
          );
          if (!permiso.ok) return permiso;
          const estadia = await tx.estadias.porId(contexto.empresaId, entrada.estadiaId);
          if (estadia === null) return err("ESTADIA_NO_ENCONTRADA");
          const alcance = exigirSucursal(
            await tx.autorizacion.sucursalesDelActor(contexto),
            aSucursalId(estadia.sucursalId),
          );
          if (!alcance.ok) return alcance;
          return ok(await fichasParaElegirEnTx(tx, contexto, dependencias.reglas, estadia));
        },
      );
    },
  };
}
