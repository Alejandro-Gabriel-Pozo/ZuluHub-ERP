"use server";

import type { ErrorPublico } from "../../../../../src/capacidades/experiencia/respuesta";
import { cambiarLaFuncion } from "../../../servidor/configuracion";

/** «Encender» o «Apagar»: la función, cómo se la quiere y el número que veía la pantalla los liga la página con `.bind`; el servidor valida los tres. */
export async function cambiarFuncionAccion(
  clave: string,
  encendido: boolean,
  numeroVisto: number,
  previo: Readonly<{ error: ErrorPublico | null }>,
  datos: FormData,
): Promise<Readonly<{ error: ErrorPublico | null }>> {
  void previo;
  void datos;
  const hecho = await cambiarLaFuncion({ clave, encendido, numeroVisto });
  return { error: hecho.ok ? null : hecho.error };
}
