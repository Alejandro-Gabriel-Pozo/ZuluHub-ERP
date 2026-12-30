import { errorDeCodigo, type Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import { ok } from "../primitivas/resultado/resultado";
import type { DependenciasDeRespuesta } from "./a-respuesta";
import { entradaDeConfirmarDatosFiscales } from "./entradas-de-facturas";
import { accionDeCompras } from "./errores-de-compras";
import type { Web } from "./web";

/** Lo cargado sin datos fiscales confirmados (DEC-COM-272): la lista de pendientes y confirmar uno. */
export type DependenciasDeDatosFiscalesWeb = Readonly<{
  consultas: () => Pick<ReturnType<Web["consultasDeCompras"]>, "comprobantesSinConfirmar">;
  casosDeUso: () => Pick<ReturnType<Web["casosDeUsoDeCompras"]>, "confirmarDatosFiscales">;
  respuesta: DependenciasDeRespuesta;
}>;

export type SinConfirmarParaLaPantalla = readonly Readonly<{
  comprobanteId: string;
  proveedor: string;
  tipo: string | null;
  puntoDeVenta: number | null;
  numero: number | null;
  fecha: string | null;
  iva: string;
}>[];

export function listarSinConfirmar(
  d: DependenciasDeDatosFiscalesWeb,
  contexto: ContextoOperativo,
): Promise<Respuesta<SinConfirmarParaLaPantalla>> {
  return accionDeCompras(
    d.respuesta,
    null,
    () => ok(null),
    () => d.consultas().comprobantesSinConfirmar(contexto),
    (filas) => filas.map((f) => ({ ...f })),
  );
}

/** Tocar dos veces o confirmar entre dos personas deja una sola confirmación; todo rechazo sale como el genérico. */
export async function confirmarLosDatosFiscales(
  d: DependenciasDeDatosFiscalesWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ comprobanteId: string; yaExistia: boolean }>>> {
  const r = await accionDeCompras(
    d.respuesta,
    crudo,
    entradaDeConfirmarDatosFiscales,
    (entrada) => d.casosDeUso().confirmarDatosFiscales(contexto, entrada),
    (salida) => ({ comprobanteId: salida.comprobanteId, yaExistia: salida.yaExistia }),
  );
  // Ese mensaje manda a cambiar la fecha de la factura, y al confirmar no se puede: sale el genérico.
  return !r.ok && r.error.codigo === "COMPRAS_FECHA_ANTERIOR_A_LOS_DATOS_FISCALES"
    ? { ok: false, error: errorDeCodigo("COMPRAS_ACCION_NO_PERMITIDA") }
    : r;
}
