import "server-only";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import {
  verLasCortesias,
  type CortesiasParaLaPantalla,
} from "../../../src/composicion/cortesias-web";
import { web } from "./composicion";
import { dependencias, sucursalDeTrabajo } from "./reservas";
import { dependenciasDeSesion } from "./sesion";

/** El servidor de «Cortesías». La empresa y la persona las pone `conLaEmpresa`; la sucursal, la de trabajo del dispositivo. De la dirección solo vienen las dos fechas, que valida la consulta. */
export async function cargarLasCortesias(
  contexto: ContextoOperativo,
  pedido: Readonly<{ desde?: string | undefined; hasta?: string | undefined }>,
): Promise<Respuesta<CortesiasParaLaPantalla>> {
  const sucursal = await sucursalDeTrabajo(contexto);
  if (!sucursal.ok) return sucursal;
  return verLasCortesias(
    {
      consultas: dependencias.consultas,
      identidad: web.consultasDeIdentidad,
      respuesta: dependenciasDeSesion.respuesta,
    },
    contexto,
    sucursal.dato,
    pedido,
  );
}
