import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import { accionDeWeb } from "./accion-de-web";
import { entradaDeTraerDesdeArca } from "./entradas-de-facturacion";
import type { DependenciasDeFacturacionWeb } from "./facturacion-web";

/**
 * «Traer desde ARCA» (DEC-FIS-050) para la web. Vive aparte de `facturacion-web.ts` (que ya está en el tope de tamaño) y sigue sus mismas reglas: el
 * `contexto` lo resuelve el servidor, la entrada se valida con lista de permitidos y la respuesta ya sale traducida.
 */

/** Lo que la pantalla de «Traer desde ARCA» necesita: solo números y motivos con nombre (ningún texto de ARCA, credencial de acceso ni certificado). */
export type PuntosDeArcaParaTraerParaLaPantalla =
  | Readonly<{
      estado: "CONSULTADO";
      paraTraer: readonly number[];
      yaEstan: readonly number[];
    }>
  | Readonly<{
      estado: "SIN_CONSULTAR";
      motivo:
        | "CERTIFICADO_FALTANTE"
        | "CERTIFICADO_VENCIDO"
        | "CERTIFICADO_NO_SIRVE"
        | "CUIT_NO_REPRESENTADA"
        | "SERVICIO_NO_AUTORIZADO"
        | "ARCA_NO_RESPONDE";
    }>;

/**
 * Los puntos de venta de ARCA que el emisor todavía no tiene en Pedernal, de solo lectura. El `emisorId` sale del estado de la configuración fiscal de la
 * empresa, no del navegador, y el servidor valida permiso y empresa.
 */
export function traerDesdeArca(
  d: DependenciasDeFacturacionWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<PuntosDeArcaParaTraerParaLaPantalla>> {
  return accionDeWeb(
    d.respuesta,
    crudo,
    entradaDeTraerDesdeArca,
    (entrada) => d.casosDeUso().traerDesdeArca(contexto, entrada),
    (s): PuntosDeArcaParaTraerParaLaPantalla =>
      s.estado === "CONSULTADO"
        ? { estado: "CONSULTADO", paraTraer: [...s.paraTraer], yaEstan: [...s.yaEstan] }
        : { estado: "SIN_CONSULTAR", motivo: s.motivo },
  );
}
