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
import type { Cargo, Cuenta } from "../persistencia/repositorio-de-cuenta";
import type { Renglon } from "../persistencia/repositorio-de-precio";
import { DECLARACIONES_DE_CONSULTAS_DE_RESERVAS as D } from "./declaraciones";

type R<S> = Resultado<S, ErrorDeReservas | ErrorDePersistencia>;

// Serializable (la de fábrica): los cargos, el saldo y las noches sin pasar salen de una sola foto.
const LECTURA = { soloLectura: true } as const;

export type EntradaDeLaCuentaDeLaEstadia = Readonly<{ estadiaId: string }>;
export type CuentaDeLaEstadia = Readonly<{
  /** `null` si todavía no se abrió. */
  cuenta: Cuenta | null;
  cargos: readonly Cargo[];
  /** La suma de los cargos (texto decimal): «saldo hoy». */
  saldo: string;
  /** Las noches pactadas que todavía no se pasaron a la cuenta. */
  sinPasar: readonly Renglon[];
}>;

/** La cuenta de una estadía (guard `folios.ver`; la sucursal en el alcance de quien mira): sus cargos, el saldo y lo que falta pasar. Los importes los suma la base. */
export function crearConsultasDeCuenta(dependencias: DependenciasDeReservas) {
  return {
    cuentaDeLaEstadia: async (
      contexto: ContextoOperativo,
      entrada: EntradaDeLaCuentaDeLaEstadia,
    ): Promise<R<CuentaDeLaEstadia>> => {
      if (typeof entrada.estadiaId !== "string" || !ES_UUID.test(entrada.estadiaId)) {
        return err("IDENTIFICADOR_INVALIDO");
      }
      return dependencias.transacciones.ejecutar(
        { contexto, ...LECTURA },
        async (tx): Promise<R<CuentaDeLaEstadia>> => {
          const permiso = await exigirAccion(dependencias.reglas, D.cuentaDeLaEstadia.accion, () =>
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
          const cuenta = await tx.cuentasDeEstadia.principalDe(contexto.empresaId, estadia.id);
          const renglones = await tx.renglonesPactados.vigentes(contexto.empresaId, estadia.id);
          return ok({
            cuenta,
            cargos:
              cuenta === null
                ? []
                : await tx.cuentasDeEstadia.cargos(contexto.empresaId, cuenta.id),
            saldo:
              cuenta === null
                ? "0.00"
                : await tx.cuentasDeEstadia.saldo(contexto.empresaId, cuenta.id),
            sinPasar: renglones.filter((r) => r.liquidacionId === null),
          });
        },
      );
    },
  };
}
