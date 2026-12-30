import type { RepositorioDeEmpresas } from "../modulos/empresas/publico";
import type { RepositorioDeTenants } from "../modulos/tenants/publico";
import type { EmpresaId, MarcaComercialId } from "../primitivas/identificadores/marca";

/** La marca del tenant de esa empresa: un trabajo la necesita para leer los permisos de la persona a cuyo nombre actúa. `null` si no se ve. */
export async function marcaDeLaEmpresaEnTx(
  tx: Readonly<{ empresas: RepositorioDeEmpresas; tenants: RepositorioDeTenants }>,
  empresa: EmpresaId,
): Promise<MarcaComercialId | null> {
  const fila = await tx.empresas.obtener(empresa);
  return fila === null ? null : tx.tenants.marcaDe(fila.tenantId);
}
