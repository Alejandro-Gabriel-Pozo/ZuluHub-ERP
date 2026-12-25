import "server-only";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import {
  verLasCerradasSinConsumo,
  type CerradasParaLaPantalla,
} from "../../../src/composicion/cerradas-sin-consumo-web";
import { web } from "./composicion";
import { sucursalDeTrabajo } from "./salon";
import { dependenciasDeSesion } from "./sesion";

/** El servidor del reporte de cuentas cerradas sin consumo. La empresa y la persona las pone `conLaEmpresa`; la sucursal, la de trabajo del dispositivo. De la dirección solo vienen las dos fechas, que valida la consulta. */
export async function cargarLasCerradasSinConsumo(
  contexto: ContextoOperativo,
  pedido: Readonly<{ desde?: string | undefined; hasta?: string | undefined }>,
): Promise<Respuesta<CerradasParaLaPantalla>> {
  const sucursal = await sucursalDeTrabajo(contexto);
  if (!sucursal.ok) return sucursal;
  return verLasCerradasSinConsumo(
    {
      consultas: web.consultasDeSalon,
      identidad: web.consultasDeIdentidad,
      respuesta: dependenciasDeSesion.respuesta,
    },
    contexto,
    sucursal.dato,
    pedido,
  );
}
