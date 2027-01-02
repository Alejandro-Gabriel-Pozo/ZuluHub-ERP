import type { ClaveAccion } from "../../../capacidades/modulos/catalogo";
import type { DeclaracionDeCaso } from "../../../capacidades/permisos/declaracion";
import type { ReglasDeEmpresa } from "../../../capacidades/permisos/empresa";
import { exigirSucursal } from "../../../capacidades/permisos/alcance";
import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { sucursalId as aSucursalId } from "../../../primitivas/identificadores/marca";
import { ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia, Transacciones } from "../../../puertos/transacciones";
import type { TxDeGrupos } from "../casos-de-uso/grupos";

export const DECLARACIONES_DE_CONSULTAS_DE_GRUPOS = {
  listarGruposDeSucursales: { accion: "sucursales.ver" },
  /** La ventana «Vincular sucursales»: la ve quien puede vincular, sin necesitar `sucursales.ver`. */
  gruposParaVincular: { accion: "tarifas.editar" },
} as const satisfies Record<string, DeclaracionDeCaso>;

export type GrupoVisible = Readonly<{
  id: string;
  nombre: string;
  version: number;
  /** Solo las del alcance de quien consulta. */
  sucursalIds: readonly string[];
  /** Cuántas sucursales del grupo quedan fuera de su alcance: nunca se dice cuáles. */
  fueraDeAlcance: number;
}>;

export type ErrorAlListarGrupos = MotivoDeRechazo | ErrorDePersistencia;

export function crearConsultasDeGrupos({
  transacciones,
  reglas,
}: Readonly<{ transacciones: Transacciones<TxDeGrupos>; reglas: ReglasDeEmpresa }>) {
  const listar =
    (accion: ClaveAccion) =>
    (
      contexto: ContextoOperativo,
    ): Promise<Resultado<readonly GrupoVisible[], ErrorAlListarGrupos>> =>
      transacciones.ejecutar(
        { contexto, soloLectura: true },
        async (tx): Promise<Resultado<readonly GrupoVisible[], MotivoDeRechazo>> => {
          const permiso = await exigirAccion(reglas, accion, () =>
            tx.autorizacion.delActor(contexto),
          );
          if (!permiso.ok) return permiso;
          const alcance = await tx.autorizacion.sucursalesDelActor(contexto, {
            incluirDesactivadas: true,
          });
          const grupos = await tx.grupos.listarActivos(contexto.empresaId);
          return ok(
            grupos.flatMap((g) => {
              const visibles = g.sucursalIds.filter(
                (id) => exigirSucursal(alcance, aSucursalId(id)).ok,
              );
              // Un grupo sin ninguna sucursal visible no se muestra.
              if (visibles.length === 0) return [];
              return [
                {
                  id: g.id,
                  nombre: g.nombre,
                  version: g.version,
                  sucursalIds: visibles,
                  fueraDeAlcance: g.sucursalIds.length - visibles.length,
                },
              ];
            }),
          );
        },
      );
  return {
    listarGruposDeSucursales: listar(
      DECLARACIONES_DE_CONSULTAS_DE_GRUPOS.listarGruposDeSucursales.accion,
    ),
    gruposParaVincular: listar(DECLARACIONES_DE_CONSULTAS_DE_GRUPOS.gruposParaVincular.accion),
  } satisfies Record<keyof typeof DECLARACIONES_DE_CONSULTAS_DE_GRUPOS, unknown>;
}

export type ConsultasDeGrupos = ReturnType<typeof crearConsultasDeGrupos>;
