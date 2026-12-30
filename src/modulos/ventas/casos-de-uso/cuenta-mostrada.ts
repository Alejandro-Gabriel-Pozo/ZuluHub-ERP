import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { ReglasDeEmpresa } from "../../../capacidades/permisos/empresa";
import type { ContextoOperativo } from "../../../contexto/contexto";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { MotivoDelSistema } from "../dominio/motivo";
import type { CargaDeAutorizacion } from "../../../puertos/autorizacion";

/** Si el cliente ya vio la cuenta (por pantalla, impresión o cobro): lo guarda el salón; ventas solo lo pregunta. */
export interface LecturaDeCuentaMostrada {
  estaMostrada(empresa: EmpresaId, cuentaId: string): Promise<boolean>;
}

/** Quién saca: una persona (con su motivo, y las reglas para preguntar su permiso) o el sistema (unir, dividir, liberar), que no saca plata de la cuenta. */
export type QuienSaca =
  | Readonly<{ motivo: string; motivoDelSistema?: never; reglas: ReglasDeEmpresa }>
  | Readonly<{ motivoDelSistema: MotivoDelSistema; motivo?: never; reglas?: never }>;

/**
 * Con la cuenta ya mostrada, sacar algo pide `cuentas.anular_mostrada` (DEC-AUD-009, DEC-CAJ-182). La pregunta se hace DENTRO de la transacción serializable que anula: mostrarla a la vez no se cuela. Lo que
 * mueve el sistema (unir, dividir, liberar) no pasa por acá.
 */
export async function exigirPermisoSiEstaMostrada(
  tx: Readonly<{ cuentasMostradas: LecturaDeCuentaMostrada; autorizacion: CargaDeAutorizacion }>,
  reglas: ReglasDeEmpresa,
  contexto: ContextoOperativo,
  cuentaId: string,
): Promise<Resultado<null, "SIN_PERMISO">> {
  if (!(await tx.cuentasMostradas.estaMostrada(contexto.empresaId, cuentaId))) return ok(null);
  const permiso = await exigirAccion(reglas, "cuentas.anular_mostrada", () =>
    tx.autorizacion.delActor(contexto),
  );
  return permiso.ok ? ok(null) : err("SIN_PERMISO");
}
