import "server-only";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import {
  verLasSinPrecio,
  type SinPrecioParaLaPantalla,
} from "../../../src/composicion/sin-precio-web";
import { dependencias, sucursalDeTrabajo } from "./reservas";
import { dependenciasDeSesion } from "./sesion";

/** El servidor de «Sin precio». La empresa y la persona las pone `conLaEmpresa`; la sucursal, la de trabajo del dispositivo. De la dirección no viene nada. */
export async function cargarLasSinPrecio(
  contexto: ContextoOperativo,
): Promise<Respuesta<SinPrecioParaLaPantalla>> {
  const sucursal = await sucursalDeTrabajo(contexto);
  if (!sucursal.ok) return sucursal;
  return verLasSinPrecio(
    { consultas: dependencias.consultas, respuesta: dependenciasDeSesion.respuesta },
    contexto,
    sucursal.dato,
  );
}
