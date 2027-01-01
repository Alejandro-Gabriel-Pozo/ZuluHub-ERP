import { z } from "zod";
import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import { ok } from "../primitivas/resultado/resultado";
import { aRespuesta, aRespuestaDeExcepcion, errDelRechazo } from "./a-respuesta";
import type { crearAnulacionDeCobroDeReservas } from "./anulacion-de-cobro-de-reservas";
import { identificador, leer, texto } from "./entradas-de-facturacion-lectura";
import { traducirErrorDeCaja } from "./errores-de-caja";
import { respuestaGenericaDeReservas, traducirErrorDeReservas } from "./errores-de-reservas";
import type { DependenciasDeReservasWeb } from "./reservas-web-listas";
import { esEstadiaDeLaSucursal } from "./reservas-web-pertenencia";

/**
 * «Anular» una seña desde la cuenta de la estadía. La SUCURSAL la pone el servidor; del navegador vienen la estadía, el cobro, la clave del intento y el motivo. Permisos, caja abierta y estado
 * del cobro los decide el servidor. Vive acá para probarse con la base real sin levantar Next. Previene: anular la seña de una estadía de otra sucursal y anular dos veces por un doble toque.
 */
export type DependenciasDeAnularElCobroWeb = DependenciasDeReservasWeb &
  Readonly<{ anulacion: () => ReturnType<typeof crearAnulacionDeCobroDeReservas> }>;

const forma = z.strictObject({
  estadiaId: identificador,
  cobroId: identificador,
  claveIdempotencia: identificador,
  motivo: texto,
});

/** Los rechazos propios del cobro salen por Reservas; los de la Caja (caja cerrada, de otra persona, sin efectivo) con los textos que ya usa Caja. */
const traducirErrorDeAnular = (error: unknown): unknown => {
  const deCaja = traducirErrorDeCaja(error);
  return deCaja === error ? traducirErrorDeReservas(error) : deCaja;
};

export async function anularElCobroDeLaEstadia(
  d: DependenciasDeAnularElCobroWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ yaEstaba: boolean }>>> {
  const pedido = leer(forma, crudo);
  if (sucursalId === "" || !pedido.ok) return respuestaGenericaDeReservas();
  const e = pedido.valor;
  try {
    const suya = await esEstadiaDeLaSucursal(d, contexto, sucursalId, e.estadiaId);
    if (suya.ok && !suya.valor) return respuestaGenericaDeReservas();
    const hecho = suya.ok
      ? await d.anulacion().anularCobroDeEstadia(contexto, {
          id: e.claveIdempotencia,
          estadiaId: e.estadiaId,
          cobroId: e.cobroId,
          motivo: e.motivo,
        })
      : suya;
    return aRespuesta(
      hecho.ok
        ? ok(hecho.valor)
        : errDelRechazo(d.respuesta, "reservas", hecho.error, traducirErrorDeAnular),
      d.respuesta,
      (s) => ({ yaEstaba: s.yaEstaba }),
    );
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}
