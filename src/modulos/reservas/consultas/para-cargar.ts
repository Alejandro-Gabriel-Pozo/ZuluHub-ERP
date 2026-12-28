import { exigirSucursal } from "../../../capacidades/permisos/alcance";
import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { comprobarQueOpera } from "../../../contexto/estados";
import { sucursalId as aSucursalId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { cargarEstadosDeLaEmpresa } from "../../empresas/publico";
import { ES_UUID } from "../casos-de-uso/comun";
import { motivoSinConsumos } from "../casos-de-uso/motivo-sin-consumos";
import type { DependenciasDeReservas } from "../casos-de-uso/contrato";
import type { ErrorDeReservas } from "../casos-de-uso/errores";
import { DECLARACIONES_DE_CONSULTAS_DE_RESERVAS as D } from "./declaraciones";

type R<S> = Resultado<S, ErrorDeReservas | ErrorDePersistencia>;

const LECTURA = { soloLectura: true } as const;

export type EntradaDeHabitacionesParaCargar = Readonly<{ sucursalId: string }>;
export type HabitacionParaCargar = Readonly<{
  estadiaId: string;
  habitacion: string;
  titular: string;
  /** Con `false` la habitación se muestra igual, con el aviso de que se cobra en el momento (dueño, 25/12/2026). */
  puedeCargar: boolean;
}>;

/**
 * Las habitaciones con el huésped en la casa de UNA sucursal, para elegir a cuál cargar un consumo (guard `estadias.cargar_consumo`; la sucursal en el alcance): habitación y titular, sin
 * importes ni otros datos de la persona. Quien decide al confirmar es la venta, no esta lista.
 */
export function crearConsultasParaCargar(dependencias: DependenciasDeReservas) {
  return {
    habitacionesParaCargar: async (
      contexto: ContextoOperativo,
      entrada: EntradaDeHabitacionesParaCargar,
    ): Promise<R<readonly HabitacionParaCargar[]>> => {
      if (typeof entrada.sucursalId !== "string" || !ES_UUID.test(entrada.sucursalId)) {
        return err("IDENTIFICADOR_INVALIDO");
      }
      return dependencias.transacciones.ejecutar(
        { contexto, ...LECTURA },
        async (tx): Promise<R<readonly HabitacionParaCargar[]>> => {
          const permiso = await exigirAccion(
            dependencias.reglas,
            D.habitacionesParaCargar.accion,
            () => tx.autorizacion.delActor(contexto),
          );
          if (!permiso.ok) return permiso;
          const opera = comprobarQueOpera(
            contexto.empresaId,
            await cargarEstadosDeLaEmpresa(tx, contexto.empresaId),
          );
          if (!opera.ok) return opera;
          const sucursal = aSucursalId(entrada.sucursalId);
          const alcance = exigirSucursal(
            await tx.autorizacion.sucursalesDelActor(contexto),
            sucursal,
          );
          if (!alcance.ok) return alcance;
          const enCasa = await tx.estadias.listar(contexto.empresaId, [sucursal], {
            estados: ["EN_CASA"],
          });
          const lista: HabitacionParaCargar[] = [];
          for (const e of enCasa) {
            const huesped =
              e.parteId === null ? null : await tx.partes.obtener(contexto.empresaId, e.parteId);
            const cuenta = await tx.cuentasDeEstadia.principalDe(contexto.empresaId, e.id);
            const permite = await tx.cuentasDeEstadia.permiteConsumos(contexto.empresaId, e.id);
            lista.push({
              estadiaId: e.id,
              habitacion: e.habitacion,
              titular: e.titular,
              puedeCargar: motivoSinConsumos(permite === true, huesped, cuenta) === null,
            });
          }
          return ok(lista.sort((a, b) => a.habitacion.localeCompare(b.habitacion, "es")));
        },
      );
    },
  };
}
