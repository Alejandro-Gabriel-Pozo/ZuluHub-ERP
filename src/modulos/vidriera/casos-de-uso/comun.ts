import { exigirAcciones } from "../../../capacidades/permisos/exigir";
import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";
import type { ClaveAccion } from "../../../capacidades/modulos/catalogo";
import type { ReglasDeEmpresa } from "../../../capacidades/permisos/empresa";
import type { ContextoOperativo } from "../../../contexto/contexto";
import {
  comprobarQueOpera,
  type EmpresaNoOpera,
  type EstadosDeEmpresa,
} from "../../../contexto/estados";
import type { EmpresaId, SucursalId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { exigirSucursal, type ErrorDeAlcance } from "../../../capacidades/permisos/alcance";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import {
  ERRORES_DE_CATALOGO_POR_RESTRICCION,
  type ErrorDeCatalogo,
  type LecturaDeEstados,
  type TxDeCatalogo,
} from "../../catalogo/publico";

/**
 * Lo mismo que `comun.ts` del catálogo (ADR-015 §4: cada módulo repite este wrapper fino contra su propio tipo de transacción, como ya hace `portal/casos-de-uso/comun.ts`):
 * la vidriera opera sobre las MISMAS tablas y la MISMA transacción del catálogo (`TxDeCatalogo`, por `catalogo/publico.ts`; no hay migración ni Tx propia en esta separación),
 * así que el guard, el alcance y la traducción de errores son los de catálogo, solo que vidriera los pide por SU contrato público, nunca por el interior de `modulos/catalogo`.
 */
async function cargarEstados(tx: LecturaDeEstados, id: EmpresaId): Promise<EstadosDeEmpresa> {
  const empresa = await tx.empresas.obtener(id);
  if (empresa === null) throw new Error(`la empresa ${id} no es visible para el contexto`);
  const tenant = await tx.tenants.obtener(empresa.tenantId);
  if (tenant === null) throw new Error(`el tenant de la empresa ${id} no es visible`);
  return new Map([[id, { empresa: empresa.estado, tenant: tenant.estado }]]);
}

/**
 * Primer paso de todo comando: el guard del servidor con la(s) acción(es) que declara (la persona y los módulos se leen dentro de la
 * transacción, sin caché) y que la empresa opere. Nada viene del frontend.
 */
export async function autorizar(
  tx: TxDeCatalogo,
  contexto: ContextoOperativo,
  reglas: ReglasDeEmpresa,
  acciones: readonly [ClaveAccion, ...ClaveAccion[]],
): Promise<Resultado<null, MotivoDeRechazo | EmpresaNoOpera>> {
  const permiso = await exigirAcciones(reglas, acciones, () => tx.autorizacion.delActor(contexto));
  if (!permiso.ok) return permiso;
  return comprobarQueOpera(contexto.empresaId, await cargarEstados(tx, contexto.empresaId));
}

/** Lo que afecta a toda la empresa (la carta pública, sus secciones y su orden) exige alcance sobre TODAS las sucursales. */
export async function exigirAlcanceTotal(
  tx: TxDeCatalogo,
  contexto: ContextoOperativo,
): Promise<Resultado<null, ErrorDeAlcance>> {
  const alcance = await tx.autorizacion.sucursalesDelActor(contexto);
  return alcance === "TODAS" ? ok(null) : err("SUCURSAL_FUERA_DE_ALCANCE");
}

/** El local de una acción propia de una sucursal (ocultar, la carta pública de ese local): tiene que estar en el alcance de quien pide, existir y estar abierto. */
export async function exigirSucursalAbierta(
  tx: TxDeCatalogo,
  contexto: ContextoOperativo,
  sucursal: SucursalId,
): Promise<Resultado<null, ErrorDeAlcance | "SUCURSAL_NO_ENCONTRADA" | "SUCURSAL_INACTIVA">> {
  const alcance = await tx.autorizacion.sucursalesDelActor(contexto);
  const dentro = exigirSucursal(alcance, sucursal);
  if (!dentro.ok) return dentro;
  const fila = await tx.sucursales.obtener(contexto.empresaId, sucursal);
  if (fila === null) return err("SUCURSAL_NO_ENCONTRADA");
  return fila.activa ? ok(null) : err("SUCURSAL_INACTIVA");
}

const ES_ERROR_DE_PERSISTENCIA = (error: unknown): error is ErrorDePersistencia =>
  typeof error === "object" && error !== null && "tipo" in error;

/**
 * Traducción de las restricciones de la base a errores de negocio (ADR-004): el mapa es el del catálogo (`ERRORES_DE_CATALOGO_POR_RESTRICCION`, por `catalogo/publico.ts`),
 * porque las tablas que estas restricciones protegen (carta_publica, seccion_de_carta) siguen siendo del catálogo. Una restricción sin error de negocio (`NO_TRADUCIDA`) o que
 * no figura sale como el `ErrorDePersistencia` tipado que ya es: nunca se traga ni se disfraza.
 */
export function traducir<T>(
  resultado: Resultado<T, ErrorDeCatalogo>,
): Resultado<T, ErrorDeCatalogo> {
  if (resultado.ok || !ES_ERROR_DE_PERSISTENCIA(resultado.error)) return resultado;
  const error = resultado.error;
  if (
    (error.tipo !== "Unicidad" && error.tipo !== "Referencia" && error.tipo !== "Check") ||
    error.restriccion === null ||
    !Object.hasOwn(ERRORES_DE_CATALOGO_POR_RESTRICCION, error.restriccion)
  ) {
    return resultado;
  }
  const codigo = ERRORES_DE_CATALOGO_POR_RESTRICCION[error.restriccion];
  if (codigo === undefined || codigo === "NO_TRADUCIDA") return resultado;
  return err(codigo as ErrorDeCatalogo);
}
