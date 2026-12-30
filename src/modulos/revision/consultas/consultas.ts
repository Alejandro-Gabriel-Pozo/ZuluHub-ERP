import { exigirSucursal } from "../../../capacidades/permisos/alcance";
import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { esUuidCanonico, sucursalId } from "../../../primitivas/identificadores/marca";
import { err, ok } from "../../../primitivas/resultado/resultado";
import { FORMA_DEL_NUMERO_DE_AUDITORIA } from "../dominio/numero-de-auditoria";
import type { ExcepcionParaRevisar } from "../persistencia/lecturas-para-revisar";
import type { DependenciasDeConsultasDeRevision } from "./contrato";
import { DECLARACIONES_DE_CONSULTAS } from "./declaraciones";

/** Cuántas filas trae cada página. */
export const FILAS_POR_PAGINA = 50;

/** Hasta cuántas sin revisar se cuentan; más que eso se muestra con un «+». */
export const TOPE_DE_PENDIENTES_CONTADOS = 1000;

export type EntradaDeParaRevisar = Readonly<{
  sucursalId: string;
  /** El `id` de la última fila ya vista; sin él, las más nuevas. */
  antesDe?: string | undefined;
}>;

export type PaginaParaRevisar = Readonly<{
  filas: readonly ExcepcionParaRevisar[];
  /** Con qué pedir las que siguen; `null` si no hay más. */
  siguiente: string | null;
  /** Las que faltan revisar en la sucursal: las que quien mira puede marcar y, aparte, las que hizo (las revisa otra persona). */
  pendientes: Readonly<{ deOtros: number; propias: number; hayMas: boolean }>;
}>;

/**
 * La bandeja «Para revisar». Permiso propio (`para_revisar.ver`) y solo la sucursal pedida, que tiene que estar en el alcance de quien pide
 * (sin sucursal nunca se asumen todas). Solo lee.
 */
export function crearConsultasDeRevision(dependencias: DependenciasDeConsultasDeRevision) {
  return {
    paraRevisar: (contexto: ContextoOperativo, entrada: EntradaDeParaRevisar) =>
      dependencias.transacciones.ejecutar(
        { contexto, aislamiento: "read committed", soloLectura: true },
        async (tx) => {
          const permiso = await exigirAccion(
            dependencias.reglas,
            DECLARACIONES_DE_CONSULTAS.paraRevisar.accion,
            () => tx.autorizacion.delActor(contexto),
          );
          if (!permiso.ok) return permiso;
          if (!esUuidCanonico(entrada.sucursalId)) return err("IDENTIFICADOR_INVALIDO" as const);
          const sucursal = sucursalId(entrada.sucursalId);
          const alcance = exigirSucursal(
            await tx.autorizacion.sucursalesDelActor(contexto, { incluirDesactivadas: true }),
            sucursal,
          );
          if (!alcance.ok) return alcance;
          const antesDe = entrada.antesDe ?? null;
          if (antesDe !== null && !FORMA_DEL_NUMERO_DE_AUDITORIA.test(antesDe)) {
            return err("IDENTIFICADOR_INVALIDO" as const);
          }
          const filas = await tx.paraRevisar.pagina(contexto.empresaId, {
            sucursal,
            antesDe,
            cuantas: FILAS_POR_PAGINA + 1,
          });
          const visibles = filas.slice(0, FILAS_POR_PAGINA);
          const ultima = filas.length > FILAS_POR_PAGINA ? visibles.at(-1) : undefined;
          const actores = await tx.paraRevisar.actoresSinRevisar(
            contexto.empresaId,
            sucursal,
            TOPE_DE_PENDIENTES_CONTADOS + 1,
          );
          const contados = actores.slice(0, TOPE_DE_PENDIENTES_CONTADOS);
          const propias = contados.filter((a) => a !== null && a === contexto.personaId).length;
          return ok<PaginaParaRevisar>({
            filas: visibles,
            siguiente: ultima?.id ?? null,
            pendientes: {
              deOtros: contados.length - propias,
              propias,
              hayMas: actores.length > TOPE_DE_PENDIENTES_CONTADOS,
            },
          });
        },
      ),
  } satisfies Record<keyof typeof DECLARACIONES_DE_CONSULTAS, unknown>;
}

export type ConsultasDeRevision = ReturnType<typeof crearConsultasDeRevision>;
