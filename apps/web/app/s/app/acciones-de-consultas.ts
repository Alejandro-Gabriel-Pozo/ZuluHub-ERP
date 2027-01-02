"use server";

import type { ResultadoDeAccion } from "../../../servidor/acciones";
import {
  altaDeConsulta,
  atenderConsulta,
  crearClienteDeLaConsulta,
  descartarConsultaDeAlojamiento,
} from "../../../servidor/consultas-de-alojamiento";
import type { ResultadoDeHoja } from "../../../ui/patrones/HojaDeAccionConMotivo.cliente";

// Las acciones de servidor de «Consultas», expuestas a Next. Finas: lo que hacen vive en `servidor/`. Lo que la página
// liga con `.bind` (ids, versión vista) Next lo cifra: no viaja en un campo.

export async function cargarConsultaAccion(
  id: string,
  sucursalId: string,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return altaDeConsulta(id, sucursalId, datos);
}

export async function atenderConsultaAccion(
  consultaId: string,
  version: number,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  void datos;
  return atenderConsulta(consultaId, version);
}

export async function descartarConsultaAccion(
  consultaId: string,
  version: number,
  previo: ResultadoDeHoja,
  datos: FormData,
): Promise<ResultadoDeHoja> {
  void previo;
  return descartarConsultaDeAlojamiento(consultaId, version, datos);
}

export async function crearClienteDeConsultaAccion(
  consultaId: string,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return crearClienteDeLaConsulta(consultaId, datos);
}
