"use server";

import { urlDeDescargaDelRecibido } from "../../../servidor/respuestas-de-pedidos";

// Bajar un archivo recibido por correo: la empresa y la persona salen de la sesión y el permiso lo decide el servidor.
export async function descargarAdjuntoRecibidoAccion(respuestaId: string, adjuntoId: string) {
  return urlDeDescargaDelRecibido(respuestaId, adjuntoId);
}
