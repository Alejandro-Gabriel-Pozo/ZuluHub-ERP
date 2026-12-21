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
import type { Renglon } from "../persistencia/repositorio-de-precio";
import { DECLARACIONES_DE_CONSULTAS_DE_RESERVAS as D } from "./declaraciones";

type R<S> = Resultado<S, ErrorDeReservas | ErrorDePersistencia>;

// Serializable (la de fábrica): los renglones y su suma salen de una sola foto.
const LECTURA = { soloLectura: true } as const;

export type EntradaDelPrecioDeLaEstadia = Readonly<{ estadiaId: string }>;
export type PrecioDeLaEstadia = Readonly<{
  /** Los renglones vigentes, por noche. */
  renglones: readonly Renglon[];
  /** La suma de los renglones (texto decimal); sin renglones, el importe suelto de la estadía; `null` si no hay ninguno. */
  total: string | null;
}>;

/** El precio pactado de una estadía (guard `estadias.ver`; la sucursal de la estadía en el alcance de quien mira). El total lo suma la base. */
export function crearConsultasDePrecio(dependencias: DependenciasDeReservas) {
  return {
    precioDeLaEstadia: async (
      contexto: ContextoOperativo,
      entrada: EntradaDelPrecioDeLaEstadia,
    ): Promise<R<PrecioDeLaEstadia>> => {
      if (typeof entrada.estadiaId !== "string" || !ES_UUID.test(entrada.estadiaId)) {
        return err("IDENTIFICADOR_INVALIDO");
      }
      return dependencias.transacciones.ejecutar(
        { contexto, ...LECTURA },
        async (tx): Promise<R<PrecioDeLaEstadia>> => {
          const permiso = await exigirAccion(dependencias.reglas, D.precioDeLaEstadia.accion, () =>
            tx.autorizacion.delActor(contexto),
          );
          if (!permiso.ok) return permiso;
          const opera = comprobarQueOpera(
            contexto.empresaId,
            await cargarEstadosDeLaEmpresa(tx, contexto.empresaId),
          );
          if (!opera.ok) return opera;
          const estadia = await tx.estadias.porId(contexto.empresaId, entrada.estadiaId);
          if (estadia === null) return err("ESTADIA_NO_ENCONTRADA");
          const alcance = exigirSucursal(
            await tx.autorizacion.sucursalesDelActor(contexto),
            aSucursalId(estadia.sucursalId),
          );
          if (!alcance.ok) return alcance;
          const renglones = await tx.renglonesPactados.vigentes(contexto.empresaId, estadia.id);
          const total = await tx.renglonesPactados.total(contexto.empresaId, estadia.id);
          return ok({ renglones, total: total ?? estadia.importePactado });
        },
      );
    },
  };
}
