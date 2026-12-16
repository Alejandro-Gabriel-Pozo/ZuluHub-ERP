import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { Cuit } from "../../../primitivas/identificacion-fiscal/cuit";
import type { Resultado } from "../../../primitivas/resultado/resultado";
import type { PuntoDeVentaDeArca } from "../dominio/habilitacion-en-arca";
import type { EmisorId } from "../dominio/identificadores";
import { opcionesDe, type DependenciasDeFacturacion } from "./contrato-de-facturacion";
import type { ErrorDeEmision } from "./emision-electronica";
import { puntosDeVentaConLimite } from "./llamadas-a-arca";

// =================================================================================================
// La pregunta a ARCA por los puntos de venta, con tope de frecuencia (DEC-FIS-049 y DEC-FIS-050)
// =================================================================================================

/** Cuánto vale lo que ARCA contestó para el mismo emisor: más seguido no se le vuelve a preguntar (DEC-FIS-049). */
export const VIGENCIA_DE_LA_RESPUESTA_DE_ARCA_EN_MS = 15_000;
/** Cuántas respuestas se guardan a lo sumo (las vencidas se descartan antes): un tope para que la memoria no crezca. */
const MAXIMO_DE_RESPUESTAS_GUARDADAS = 500;

export type RespuestaDeArca = Resultado<readonly PuntoDeVentaDeArca[], ErrorDeEmision>;
type Guardada = Readonly<{ hasta: number; respuesta: Promise<RespuestaDeArca> }>;

/** Qué paso y qué motivo, cuando un error de acceso a ARCA se sabe con certeza. */
export type FallaDeAcceso =
  | Readonly<{ paso: "CERTIFICADO"; motivo: "CERTIFICADO_VENCIDO" | "CERTIFICADO_NO_SIRVE" }>
  | Readonly<{ paso: "SERVICIO"; motivo: "CUIT_NO_REPRESENTADA" | "SERVICIO_NO_AUTORIZADO" }>;

export type PreguntarAArca = (
  empresaId: EmpresaId,
  emisorId: EmisorId,
  cuit: Cuit,
) => Promise<RespuestaDeArca>;

/**
 * La pregunta a ARCA por los puntos de venta del emisor (`FEParamGetPtosVenta`, con el certificado de PRODUCCIÓN), con el tope de frecuencia: lo que ARCA
 * contestó vale `VIGENCIA_DE_LA_RESPUESTA_DE_ARCA_EN_MS` para el mismo emisor de la misma empresa, y dos pedidos a la vez comparten la misma pregunta. Lo usan
 * «Activar facturación» y «Traer desde ARCA»: una sola instancia por juego de casos de uso, así los dos comparten el tope (una regla, un lugar). El tope vive
 * en memoria de cada proceso: es una protección, no una garantía global. El resultado se guarda tal cual, también cuando ARCA no respondió: no se la golpea
 * en cada clic mientras está caída. Previene: que cada clic o cada pantalla le pegue a ARCA.
 * Chequeo: `diagnosticar-activacion.test.ts` (tope, vencimiento y pedidos a la vez) y `traer-desde-arca.test.ts` (el tope compartido).
 */
export function armarPuntosDeVentaDeArcaConTope(
  dependencias: DependenciasDeFacturacion,
): PreguntarAArca {
  const { emision, reloj } = dependencias;
  const opciones = opcionesDe(dependencias);
  const guardadas = new Map<string, Guardada>();

  return function preguntarAArca(
    empresaId: EmpresaId,
    emisorId: EmisorId,
    cuit: Cuit,
  ): Promise<RespuestaDeArca> {
    const ahora = reloj.ahora().getTime();
    const clave = `${empresaId}|${emisorId}`;
    const vigente = guardadas.get(clave);
    if (vigente !== undefined && vigente.hasta > ahora) return vigente.respuesta;
    if (guardadas.size >= MAXIMO_DE_RESPUESTAS_GUARDADAS) {
      for (const [otra, g] of guardadas) if (g.hasta <= ahora) guardadas.delete(otra);
      // Si siguen todas vigentes (un pico), se suelta la más vieja: nunca se supera el tope.
      if (guardadas.size >= MAXIMO_DE_RESPUESTAS_GUARDADAS) {
        const primera = guardadas.keys().next();
        if (primera.done !== true) guardadas.delete(primera.value);
      }
    }
    const respuesta = puntosDeVentaConLimite(
      emision.para(empresaId, emisorId, "PRODUCCION"),
      cuit,
      opciones.tiempos,
    );
    guardadas.set(clave, { hasta: ahora + VIGENCIA_DE_LA_RESPUESTA_DE_ARCA_EN_MS, respuesta });
    return respuesta;
  };
}

/**
 * Qué paso y qué motivo corresponde a un error del servicio de emisión, o `null` si no se sabe (ARCA caída, acceso en trámite, un problema
 * del sistema): lo que no se sabe no se da por bueno ni por malo. La `causa`, cuando ARCA la dio con certeza, manda sobre el `codigo`.
 */
export function fallaDeAcceso(error: ErrorDeEmision): FallaDeAcceso | null {
  switch (error.causa) {
    case "CERTIFICADO_VENCIDO":
      return { paso: "CERTIFICADO", motivo: "CERTIFICADO_VENCIDO" };
    case "CERTIFICADO_NO_RECONOCIDO":
      return { paso: "CERTIFICADO", motivo: "CERTIFICADO_NO_SIRVE" };
    case "CUIT_NO_REPRESENTADA":
      return { paso: "SERVICIO", motivo: "CUIT_NO_REPRESENTADA" };
    case "PUNTO_DE_VENTA_NO_HABILITADO":
    case "PROBLEMA_DEL_SISTEMA":
      return null;
    case undefined:
      break;
  }
  switch (error.codigo) {
    case "SIN_CREDENCIAL":
      return { paso: "CERTIFICADO", motivo: "CERTIFICADO_NO_SIRVE" };
    case "AUTORIZACION_DEL_SERVICIO_FALTANTE":
      return { paso: "SERVICIO", motivo: "SERVICIO_NO_AUTORIZADO" };
    case "SERVICIO_NO_DISPONIBLE":
    case "ACCESO_YA_EMITIDO":
      return null;
  }
}

/**
 * Los números que ARCA tiene para facturar por web services: CAE, sin baja ni bloqueo, sin repetidos y ascendentes. Una regla, un lugar: la usan «Usar»
 * (DEC-FIS-049) y «Traer desde ARCA» (DEC-FIS-050); cada uno descuenta después los que el emisor ya tiene en Pedernal.
 */
export function numerosHabilitadosEnArca(informados: readonly PuntoDeVentaDeArca[]): number[] {
  const unicos = new Set(
    informados
      .filter((p) => p.emision === "CAE" && !p.bloqueado && !p.dadoDeBaja)
      .map((p) => p.numero),
  );
  return [...unicos].sort((a, b) => a - b);
}
