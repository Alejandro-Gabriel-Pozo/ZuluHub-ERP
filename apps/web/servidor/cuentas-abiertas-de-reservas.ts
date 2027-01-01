import "server-only";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import type { CuentasAbiertas } from "../../../src/capacidades/experiencia/vista-de-cuentas-abiertas";
import { verLasCuentasAbiertas } from "../../../src/composicion/cuentas-abiertas-web";
import { diciendoElPermiso } from "./permisos-de-la-persona";
import { sucursalDeTrabajo } from "./reservas";
import { dependenciasDeSesion } from "./sesion";
import { web } from "./composicion";

/** El servidor de «Cuentas abiertas». La empresa y la persona las pone `conLaEmpresa`; la sucursal, la de trabajo del dispositivo. Si falta el permiso, se dice cuál. */
export async function cargarLasCuentasAbiertas(
  contexto: ContextoOperativo,
  despuesDe: Readonly<{ entrada: string; estadiaId: string }> | undefined,
): Promise<Respuesta<CuentasAbiertas>> {
  const sucursal = await sucursalDeTrabajo(contexto);
  if (!sucursal.ok) return sucursal;
  const respuesta = await verLasCuentasAbiertas(
    { respuesta: dependenciasDeSesion.respuesta, cuentasAbiertas: web.cuentasAbiertas },
    contexto,
    sucursal.dato,
    despuesDe,
  );
  return diciendoElPermiso(contexto, respuesta, "folios.ver");
}
