import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { candidatosALaHora } from "../casos-de-uso/candidatos-de-turno";
import { ES_UUID, exigirLaSucursal, prepararCaso } from "../casos-de-uso/comun";
import type { DependenciasDeReservas } from "../casos-de-uso/contrato";
import type { ErrorDeReservas } from "../casos-de-uso/errores";

export type EntradaDeProfesionalesLibres = Readonly<{
  servicioId: string;
  fecha: string;
  horaDesde: string;
}>;
export type ProfesionalLibre = Readonly<{ recursoId: string; nombre: string }>;
type Libres = Resultado<readonly ProfesionalLibre[], ErrorDeReservas>;

/**
 * Quiénes pueden tomar ese servicio a esa hora (guard `turnos.crear`), en el orden del profesional. Vacío: la franja no se ofrece. Solo informa: al dar el turno se vuelve a decidir con todo tomado.
 */
export function armarProfesionalesLibres(dependencias: DependenciasDeReservas) {
  return async function profesionalesLibres(
    contexto: ContextoOperativo,
    entrada: EntradaDeProfesionalesLibres,
  ): Promise<Resultado<readonly ProfesionalLibre[], ErrorDeReservas | ErrorDePersistencia>> {
    if (!ES_UUID.test(entrada.servicioId)) return err("IDENTIFICADOR_INVALIDO");
    return dependencias.transacciones.ejecutar({ contexto }, async (tx): Promise<Libres> => {
      const previo = await prepararCaso(tx, contexto, dependencias.reglas, "turnos.crear");
      if (!previo.ok) return previo;
      const servicio = await tx.serviciosDeTurno.porId(contexto.empresaId, entrada.servicioId);
      if (servicio === null) return err("SERVICIO_NO_ENCONTRADO");
      const alcance = await exigirLaSucursal(tx, contexto, servicio.sucursalId);
      if (!alcance.ok) return alcance;
      if (!servicio.activo) return ok([]);
      const candidatos = await candidatosALaHora(tx, contexto, dependencias, servicio, entrada);
      if (!candidatos.ok) return candidatos;
      return ok(
        [...candidatos.valor]
          .sort((a, b) => a.orden - b.orden || a.recursoId.localeCompare(b.recursoId))
          .map((p) => ({ recursoId: p.recursoId, nombre: p.nombre })),
      );
    });
  };
}
