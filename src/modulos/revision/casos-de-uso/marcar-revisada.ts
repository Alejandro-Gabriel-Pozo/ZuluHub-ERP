import { exigirSucursal, type ErrorDeAlcance } from "../../../capacidades/permisos/alcance";
import type { ReglasDeEmpresa } from "../../../capacidades/permisos/empresa";
import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { comprobarQueOpera, type EmpresaNoOpera } from "../../../contexto/estados";
import { esUuidCanonico, sucursalId } from "../../../primitivas/identificadores/marca";
import { exigirClave, type ErrorDeClave } from "../../../primitivas/libro/clave";
import { decidirPorHuella, huellaDeCampos } from "../../../primitivas/libro/huella";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { Auditoria } from "../../../puertos/auditoria";
import type { CargaDeAutorizacion } from "../../../puertos/autorizacion";
import type { Transacciones } from "../../../puertos/transacciones";
import { cargarEstadosDeLaEmpresa, type LecturaDeEstados } from "../../empresas/publico";
import {
  FORMA_DEL_NUMERO_DE_AUDITORIA,
  type LecturasParaRevisar,
} from "../persistencia/lecturas-para-revisar";
import {
  MAXIMO_DE_MARCAS,
  type RepositorioDeRevisiones,
} from "../persistencia/repositorio-de-revisiones";
import { DECLARACIONES_DE_REVISION } from "./declaraciones";

export type TxDeRevision = LecturaDeEstados &
  Readonly<{
    paraRevisar: LecturasParaRevisar;
    revisiones: RepositorioDeRevisiones;
    auditoria: Auditoria;
    autorizacion: CargaDeAutorizacion;
  }>;

export type DependenciasDeRevision = Readonly<{
  transacciones: Transacciones<TxDeRevision>;
  reglas: ReglasDeEmpresa;
}>;

export type EntradaDeMarcarRevisada = Readonly<{
  sucursalId: string;
  /** El número del registro de auditoría (el `id` de la fila de la lista). */
  id: string;
  /** `true` marca como revisada; `false` la desmarca. */
  revisada: boolean;
  /** El `numeroDeRevision` que la persona vio: si cambió mientras tanto, no se pisa lo que hizo otro. */
  numeroVisto: number;
  claveIdempotencia: string;
}>;

type Fallo =
  | MotivoDeRechazo
  | EmpresaNoOpera
  | ErrorDeAlcance
  | ErrorDeClave
  | "IDENTIFICADOR_INVALIDO"
  | "EXCEPCION_NO_ENCONTRADA"
  | "NO_PODES_REVISAR_LO_PROPIO"
  | "CLAVE_REUTILIZADA"
  | "LA_MARCA_CAMBIO"
  | "SIN_MAS_CAMBIOS";
type Salida = Readonly<{ yaExistia: boolean }>;

/**
 * Marcar o desmarcar una excepción como revisada (A-94 p.15; dueño 26/12: 8b «No la puede revisar él mismo», 8d «Marcar y desmarcar queda
 * registrado»). Permiso propio, sucursal en el alcance, y la marca y su auditoría en la misma transacción.
 */
export function armarMarcarRevisada({ transacciones, reglas }: DependenciasDeRevision) {
  return (contexto: ContextoOperativo, entrada: EntradaDeMarcarRevisada) =>
    transacciones.ejecutar(
      { contexto, aislamiento: "read committed" },
      async (tx): Promise<Resultado<Salida, Fallo>> => {
        const permiso = await exigirAccion(
          reglas,
          DECLARACIONES_DE_REVISION.marcarRevisada.accion,
          () => tx.autorizacion.delActor(contexto),
        );
        if (!permiso.ok) return permiso;
        const opera = comprobarQueOpera(
          contexto.empresaId,
          await cargarEstadosDeLaEmpresa(tx, contexto.empresaId),
        );
        if (!opera.ok) return opera;
        const persona = contexto.personaId;
        if (persona === null) return err("SIN_PERMISO" as const);
        if (
          !esUuidCanonico(entrada.sucursalId) ||
          !FORMA_DEL_NUMERO_DE_AUDITORIA.test(entrada.id)
        ) {
          return err("IDENTIFICADOR_INVALIDO" as const);
        }
        const sucursal = sucursalId(entrada.sucursalId);
        const alcance = exigirSucursal(
          await tx.autorizacion.sucursalesDelActor(contexto),
          sucursal,
        );
        if (!alcance.ok) return alcance;
        const clave = exigirClave(entrada.claveIdempotencia);
        if (!clave.ok) return clave;

        const fila = await tx.paraRevisar.una(contexto.empresaId, sucursal, entrada.id);
        if (fila === null) return err("EXCEPCION_NO_ENCONTRADA" as const);
        if (fila.actorPersonaId === persona) return err("NO_PODES_REVISAR_LO_PROPIO" as const);

        const huella = huellaDeCampos([entrada.id, entrada.revisada ? 1 : 0, entrada.numeroVisto]);
        const decision = decidirPorHuella(
          await tx.revisiones.huellaDeLaClave(contexto.empresaId, clave.valor),
          huella,
        );
        if (decision === "CLAVE_REUTILIZADA") return err("CLAVE_REUTILIZADA" as const);
        if (decision === "REPETIDA") return ok({ yaExistia: true });

        // Se marca lo que no está marcado y se desmarca lo que sí: la paridad del número dice cómo está.
        const estaRevisada = fila.numeroDeRevision % 2 === 1;
        if (fila.numeroDeRevision !== entrada.numeroVisto || estaRevisada === entrada.revisada) {
          return err("LA_MARCA_CAMBIO" as const);
        }
        if (fila.numeroDeRevision >= MAXIMO_DE_MARCAS) return err("SIN_MAS_CAMBIOS" as const);
        const agregada = await tx.revisiones.agregar({
          empresa: contexto.empresaId,
          auditoriaId: entrada.id,
          numero: fila.numeroDeRevision + 1,
          revisada: entrada.revisada,
          persona,
          clave: clave.valor,
          huella,
        });
        if (!agregada) {
          // Otro pedido ganó mientras tanto: si era este mismo (doble clic), ya está hecho.
          const guardada = await tx.revisiones.huellaDeLaClave(contexto.empresaId, clave.valor);
          return guardada === huella ? ok({ yaExistia: true }) : err("LA_MARCA_CAMBIO" as const);
        }
        await tx.auditoria.registrar({
          empresaId: contexto.empresaId,
          actorPersonaId: persona,
          accion: entrada.revisada ? "EXCEPCION_REVISADA" : "EXCEPCION_DESMARCADA",
          entidad: "revision_de_excepcion",
          entidadId: entrada.id,
          despues: { numero: fila.numeroDeRevision + 1 },
        });
        return ok({ yaExistia: false });
      },
    );
}
