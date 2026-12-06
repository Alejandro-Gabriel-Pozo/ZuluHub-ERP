import { exigirSucursal, type ErrorDeAlcance } from "../../../capacidades/permisos/alcance";
import type { ContextoOperativo } from "../../../contexto/contexto";
import type { SucursalId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { RolDeEmpresa } from "../dominio/invitacion";
import type { TxDeIdentidad } from "./contrato";

/**
 * El alcance de sucursales que da cada rol base (el mismo que resuelve `sucursalesDelActor` en el adaptador: gerente y administrador, todas; el operador, las asignadas). Es un `Record` completo a propósito: un
 * rol base nuevo no compila hasta decir su alcance, y la comparación no es un `rol === "..."` (regla «el rol no autoriza»).
 */
const ALCANCE_DEL_ROL: Readonly<Record<RolDeEmpresa, "TODAS" | "ASIGNADAS">> = {
  GERENTE: "TODAS",
  ADMINISTRADOR: "TODAS",
  OPERADOR: "ASIGNADAS",
};

/** ¿El rol base opera en TODAS las sucursales? (la misma tabla que usa la invitación: una regla, un lugar). */
export function elRolTieneAlcanceTotal(rol: RolDeEmpresa | "PROPIO"): boolean {
  return rol !== "PROPIO" && ALCANCE_DEL_ROL[rol] === "TODAS";
}

/**
 * H2: quien invita no puede dar más de lo que tiene. Gerente y administrador (alcance `"TODAS"`) invitan como siempre. Cualquier otro
 * actor (un rol propio con `usuarios.invitar`) no invita un rol de alcance TODAS (`ADMINISTRADOR`) ni un rol con acciones que él no tiene
 * (la plantilla vigente del rol, contra las acciones del actor), ni asigna sucursales fuera de las suyas. Falla cerrado: sin plantilla
 * vigente o sin la lista de acciones del actor, no invita. Los dos primeros son `ROL_NO_INVITABLE`; el tercero, `SUCURSAL_FUERA_DE_ALCANCE`.
 * Previene: que un rol propio se invite un ADMINISTRADOR (alcance y permisos totales) o reparta sucursales que no son suyas.
 */
export async function exigirQueElInvitadorNoEscale(
  tx: TxDeIdentidad,
  contexto: ContextoOperativo,
  rol: RolDeEmpresa,
  sucursales: readonly SucursalId[],
): Promise<Resultado<null, "ROL_NO_INVITABLE" | ErrorDeAlcance>> {
  const alcance = await tx.autorizacion.sucursalesDelActor(contexto, { incluirDesactivadas: true });
  if (alcance === "TODAS") return ok(null);
  // Un rol de alcance TODAS solo lo da quien ya lo tiene.
  if (ALCANCE_DEL_ROL[rol] === "TODAS") return err("ROL_NO_INVITABLE");
  const plantilla = await tx.roles.accionesDeLaPlantilla("OPERADOR");
  const actor = await tx.autorizacion.delActor(contexto);
  if (plantilla === null || actor.acciones === undefined) return err("ROL_NO_INVITABLE");
  const propias = new Set(actor.acciones);
  if (plantilla.some((accion) => !propias.has(accion))) return err("ROL_NO_INVITABLE");
  for (const sucursal of sucursales) {
    const dentro = exigirSucursal(alcance, sucursal);
    if (!dentro.ok) return dentro;
  }
  return ok(null);
}
