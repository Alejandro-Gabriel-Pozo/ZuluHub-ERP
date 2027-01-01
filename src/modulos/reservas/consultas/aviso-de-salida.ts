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
import { faltaCobrarDirectoEnTx } from "../casos-de-uso/falta-cobrar-directo-en-tx";
import { DECLARACIONES_DE_CONSULTAS_DE_RESERVAS as D } from "./declaraciones";

type R<S> = Resultado<S, ErrorDeReservas | ErrorDePersistencia>;

export type EntradaDelAvisoDeSalida = Readonly<{ estadiaId: string }>;
/** `null`: no queda nada sin cobrar (o el huésped no está en la casa). `saldo`: `null` para quien no puede ver cuentas. */
export type AvisoDeSalida = Readonly<{ saldo: string | null }> | null;

/**
 * Lo que se le muestra a quien va a registrar la salida (guard `estadias.registrar_salida`; la sucursal en el alcance): si queda algo sin cobrar y, con `folios.ver`, cuánto. Usa la MISMA cuenta que
 * el caso de uso; quien decide es él, al registrar.
 */
export function crearConsultaDelAvisoDeSalida(dependencias: DependenciasDeReservas) {
  return {
    avisoDeSalida: async (
      contexto: ContextoOperativo,
      entrada: EntradaDelAvisoDeSalida,
    ): Promise<R<AvisoDeSalida>> => {
      if (typeof entrada.estadiaId !== "string" || !ES_UUID.test(entrada.estadiaId)) {
        return err("IDENTIFICADOR_INVALIDO");
      }
      return dependencias.transacciones.ejecutar(
        { contexto, soloLectura: true },
        async (tx): Promise<R<AvisoDeSalida>> => {
          const permiso = await exigirAccion(dependencias.reglas, D.avisoDeSalida.accion, () =>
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
          if (estadia.estado !== "EN_CASA") return ok(null);
          const cuenta = await tx.cuentasDeEstadia.principalDe(contexto.empresaId, estadia.id);
          const { directo: falta } = await faltaCobrarDirectoEnTx(tx, contexto, estadia, cuenta);
          if (falta === "0.00") return ok(null);
          const veCuentas = (
            await exigirAccion(dependencias.reglas, "folios.ver", () =>
              tx.autorizacion.delActor(contexto),
            )
          ).ok;
          return ok({ saldo: veCuentas ? falta : null });
        },
      );
    },
  };
}
