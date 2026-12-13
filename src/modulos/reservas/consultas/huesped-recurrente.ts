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
import { DECLARACIONES_DE_CONSULTAS_DE_RESERVAS as D } from "./declaraciones";

type R<S> = Resultado<S, ErrorDeReservas | ErrorDePersistencia>;

const LECTURA = { aislamiento: "read committed", soloLectura: true } as const;

/**
 * `sucursalId`: la sucursal de trabajo de la pantalla (en el alcance de quien mira); la búsqueda NO se limita a ella, es de toda la empresa. `excluirEstadiaId`: una estadía que no cuenta
 * (para cuando se mire desde la ficha de una estadía; la pantalla de carga no lo usa). `excluirReservaId`: una reserva cuyas estadías no cuentan (la ficha de la reserva: sus habitaciones comparten
 * los datos del titular y se reconocerían entre sí).
 */
export type EntradaDelHuespedRecurrente = Readonly<{
  documentoTipo?: unknown;
  documentoNumero?: unknown;
  telefono?: unknown;
  email?: unknown;
  sucursalId: string;
  excluirEstadiaId?: string | undefined;
  excluirReservaId?: string | undefined;
}>;

/** Solo un sí o un no: nada de la estadía encontrada sale de acá. */
export type HuespedRecurrente = Readonly<{ yaSeAlojo: boolean }>;

/**
 * «¿Este huésped ya se alojó antes?» (DEC-RES-045), para el aviso de «Cargar reserva». Guard `estadias.crear` (el permiso de la pantalla; DEC-RES-039: sin permiso nuevo) y sucursal en el alcance
 * de quien mira. La empresa sale del contexto, nunca del pedido. Una señal inválida no da error: simplemente no cuenta, y sin ninguna señal válida la respuesta es «no». Solo lee.
 */
export function crearConsultaDelHuespedRecurrente(dependencias: DependenciasDeReservas) {
  return {
    huespedYaSeAlojo: async (
      contexto: ContextoOperativo,
      entrada: EntradaDelHuespedRecurrente,
    ): Promise<R<HuespedRecurrente>> => {
      if (typeof entrada.sucursalId !== "string" || !ES_UUID.test(entrada.sucursalId)) {
        return err("IDENTIFICADOR_INVALIDO");
      }
      for (const excluir of [entrada.excluirEstadiaId, entrada.excluirReservaId]) {
        if (excluir !== undefined && (typeof excluir !== "string" || !ES_UUID.test(excluir))) {
          return err("IDENTIFICADOR_INVALIDO");
        }
      }
      return dependencias.transacciones.ejecutar(
        { contexto, ...LECTURA },
        async (tx): Promise<R<HuespedRecurrente>> => {
          const permiso = await exigirAccion(dependencias.reglas, D.huespedYaSeAlojo.accion, () =>
            tx.autorizacion.delActor(contexto),
          );
          if (!permiso.ok) return permiso;
          const opera = comprobarQueOpera(
            contexto.empresaId,
            await cargarEstadosDeLaEmpresa(tx, contexto.empresaId),
          );
          if (!opera.ok) return opera;
          const alcance = await tx.autorizacion.sucursalesDelActor(contexto);
          const enAlcance = exigirSucursal(alcance, aSucursalId(entrada.sucursalId));
          if (!enAlcance.ok) return enAlcance;
          const yaSeAlojo = await tx.estadias.huespedYaSeAlojo(
            contexto.empresaId,
            {
              documentoTipo: entrada.documentoTipo,
              documentoNumero: entrada.documentoNumero,
              telefono: entrada.telefono,
              email: entrada.email,
            },
            entrada.excluirEstadiaId,
            entrada.excluirReservaId,
          );
          return ok({ yaSeAlojo });
        },
      );
    },
  };
}
