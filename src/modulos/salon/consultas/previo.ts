import { exigirPerilla, type ErrorDePerilla } from "../../../capacidades/planes/derechos";
import type { ErrorDeAlcance } from "../../../capacidades/permisos/alcance";
import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { comprobarQueOpera, type EmpresaNoOpera } from "../../../contexto/estados";
import type { SucursalId } from "../../../primitivas/identificadores/marca";
import { ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { cargarEstadosDeLaEmpresa } from "../../empresas/publico";
import type { DependenciasDeConsultasDeSalon, TxDeConsultasDeSalon } from "./contrato";

export type ErrorDeConsultaDeSalon =
  | MotivoDeRechazo
  | EmpresaNoOpera
  | ErrorDeAlcance
  | ErrorDePersistencia
  | ErrorDePerilla
  | "IDENTIFICADOR_INVALIDO"
  | "MESA_NO_ENCONTRADA";

/** El guard (`mesas.ver`), que la empresa opere, la perilla `salon` del plan y el alcance de sucursales de quien pide: lo primero de toda consulta. */
export async function previo(
  tx: TxDeConsultasDeSalon,
  contexto: ContextoOperativo,
  dependencias: DependenciasDeConsultasDeSalon,
): Promise<
  Resultado<"TODAS" | readonly SucursalId[], MotivoDeRechazo | EmpresaNoOpera | ErrorDePerilla>
> {
  const permiso = await exigirAccion(dependencias.reglas, "mesas.ver", () =>
    tx.autorizacion.delActor(contexto),
  );
  if (!permiso.ok) return permiso;
  const opera = comprobarQueOpera(
    contexto.empresaId,
    await cargarEstadosDeLaEmpresa(tx, contexto.empresaId),
  );
  if (!opera.ok) return opera;
  // El salón es un extra de pago: sin la perilla `salon` no se lee nada de él (las comandas, en cambio, no piden perilla).
  const incluido = exigirPerilla(await tx.derechos.deLaEmpresa(contexto), "salon", {
    empresaId: contexto.empresaId,
  });
  if (!incluido.ok) return incluido;
  return ok(await tx.autorizacion.sucursalesDelActor(contexto));
}
