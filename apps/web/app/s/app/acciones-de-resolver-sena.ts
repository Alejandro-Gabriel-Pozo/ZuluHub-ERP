"use server";

import {
  anularLaResolucionDeLaSena,
  resolverLaSenaDeUnaEstadia,
} from "../../../servidor/resolucion-de-sena";
import type { ResultadoDeHoja } from "../../../ui/patrones/HojaDeAccionConMotivo.cliente";

const campo = (datos: FormData, nombre: string): string => {
  const valor = datos.get(nombre);
  return typeof valor === "string" ? valor : "";
};

/** «Retener» o «Dejar a favor del cliente»: la estadía, el cobro, el tipo, la clave del intento y la ruta las liga la página con `.bind`; del formulario vienen el importe y el motivo. */
export async function resolverSenaAccion(
  estadiaId: string,
  cobroId: string,
  tipo: "RETENCION" | "A_FAVOR",
  clave: string,
  libreVisto: string,
  ruta: string,
  previo: ResultadoDeHoja,
  datos: FormData,
): Promise<ResultadoDeHoja> {
  void previo;
  const hecho = await resolverLaSenaDeUnaEstadia(estadiaId, {
    cobroId,
    tipo,
    claveIdempotencia: clave,
    importe: campo(datos, "importe"),
    libreVisto,
    motivo: campo(datos, "motivo"),
  });
  return hecho.ok ? { estado: "HECHO", ruta } : { estado: "ERROR", error: hecho.error };
}

export async function anularResolucionDeSenaAccion(
  estadiaId: string,
  resolucionId: string,
  clave: string,
  ruta: string,
  previo: ResultadoDeHoja,
  datos: FormData,
): Promise<ResultadoDeHoja> {
  void previo;
  const hecho = await anularLaResolucionDeLaSena(estadiaId, {
    resolucionId,
    claveIdempotencia: clave,
    motivo: campo(datos, "motivo"),
  });
  return hecho.ok ? { estado: "HECHO", ruta } : { estado: "ERROR", error: hecho.error };
}
