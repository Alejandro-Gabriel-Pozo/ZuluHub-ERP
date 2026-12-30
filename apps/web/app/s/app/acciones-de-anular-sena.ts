"use server";

import { anularLaSenaDeLaEstadia } from "../../../servidor/cuenta-de-estadia";
import type { ResultadoDeHoja } from "../../../ui/patrones/HojaDeAccionConMotivo.cliente";

/** «Anular» una seña: la estadía, el cobro, la clave del intento y la ruta las liga la página con `.bind`; del formulario solo viene el motivo. */
export async function anularSenaAccion(
  estadiaId: string,
  cobroId: string,
  clave: string,
  ruta: string,
  previo: ResultadoDeHoja,
  datos: FormData,
): Promise<ResultadoDeHoja> {
  void previo;
  const motivo = datos.get("motivo");
  const hecho = await anularLaSenaDeLaEstadia(
    estadiaId,
    cobroId,
    clave,
    typeof motivo === "string" ? motivo : "",
  );
  return hecho.ok ? { estado: "HECHO", ruta } : { estado: "ERROR", error: hecho.error };
}
