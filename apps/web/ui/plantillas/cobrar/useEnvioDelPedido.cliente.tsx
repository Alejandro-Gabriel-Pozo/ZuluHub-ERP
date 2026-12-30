"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import type { ErrorPublico, Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import type { OperacionEnviada } from "../../patrones/AvisoDeEnvio";
import {
  anotarPendiente,
  leerPendiente,
  resolverPendiente,
  useALaVista,
} from "../../patrones/pendientes-de-confirmar";
import { useEnvioConClave, type EnvioConClave } from "../../patrones/useEnvioConClave";

/** De qué mostrador o mesa es la venta, y cómo se sale de ella; la declara la pantalla de cobro para sus hojas. */
export const VentaEnCurso = createContext<
  Readonly<{ llave: string; salir: (() => void) | null }> | undefined
>(undefined);

export type EnvioDelPedido<R> = Readonly<{
  envio: EnvioConClave<R, ErrorPublico>;
  /**
   * Manda el pedido. En el PRIMER envío del intento el pedido se FIJA junto con la clave y se reusa, igual, en cada reintento (doble toque, corte de red): la misma clave con otro pedido sería
   * `CLAVE_REUTILIZADA`, y otra clave con el mismo pedido, un segundo cobro.
   */
  enviar: (pedido: Readonly<Record<string, unknown>>) => void;
  /** El último error inesperado devuelto como valor, mientras el intento sigue incierto (para mostrar su referencia `PD-…`). */
  inesperado: ErrorPublico | null;
  /** El cobro apareció registrado al preguntar: se suelta lo fijado y no se reintenta. */
  resolver: () => void;
}>;

type Opciones<R> = Readonly<{
  /** La acción de servidor. Recibe el pedido con `claveIdempotencia`; devuelve la respuesta ya traducida. */
  mandar: (pedido: unknown) => Promise<Respuesta<R>>;
  textos: Readonly<{ sinConexion: string; verificando: string }>;
  esperaEntreVerificacionesMs?: number | undefined;
  /**
   * Con esto, lo mandado y sin confirmar se recuerda en la pestaña (DEC-VEN-171). El id es la cuenta del pedido, o `id`; la llave, la de la venta en curso.
   */
  recordar?:
    | Readonly<{
        operacion: OperacionEnviada;
        rotulo: string;
        total: string;
        llave?: string | undefined;
        id?: string;
      }>
    | undefined;
}>;

/**
 * El envío de un cobro o de una anulación (idempotente por intento, [01] §6.2 y §6.4), como `useEnvioDeLaAnulacion` de facturación pero para el mostrador:
 *  - la clave la genera `useEnvioConClave` UNA vez por intento y se reusa en cada reintento;
 *  - el pedido se fija cuando sale el primer envío (adentro de `enviar`, que solo corre si de verdad se manda) y se descarta recién con una respuesta DEFINITIVA (hecha o rechazada);
 *  - un resultado INESPERADO devuelto como valor (`ERROR_INTERNO`, `NO_DISPONIBLE`) no es definitivo (el cobro pudo quedar registrado): se lanza, sin tocar lo fijado, para que el intento quede
 *    «incierto» y se reintente con la misma clave.
 * Previene: dos cobros por un doble toque o un reintento (mueve dinero y stock). Chequeo: `PantallaDeCobro.test.tsx` (doble toque, dos envíos a la vez, corte de red, inesperado).
 */
export function useEnvioDelPedido<R>({
  mandar,
  textos,
  esperaEntreVerificacionesMs,
  recordar,
}: Opciones<R>): EnvioDelPedido<R> {
  const venta = useContext(VentaEnCurso);
  // Sin mostrador ni mesa de quien recordarlo (ni id propio), no se recuerda.
  const llave = recordar?.llave ?? venta?.llave ?? (recordar?.id === undefined ? undefined : "");
  const [alAbrir] = useState(() =>
    recordar?.id === undefined ? undefined : leerPendiente(recordar.id),
  );
  const mirar = useALaVista(recordar?.id ?? null);
  const enviado = useRef<string | null>(recordar?.id ?? null);
  const delToque = useRef<Readonly<Record<string, unknown>> | null>(null);
  const fijado = useRef<Readonly<Record<string, unknown>> | null>(alAbrir?.pedido ?? null);
  const [inesperado, setInesperado] = useState<ErrorPublico | null>(null);

  const envio = useEnvioConClave<R, ErrorPublico>({
    textos,
    pendiente: alAbrir,
    ...(esperaEntreVerificacionesMs === undefined ? {} : { esperaEntreVerificacionesMs }),
    enviar: async (clave) => {
      // Solo el primer envío del intento fija; los reintentos usan lo ya fijado, aunque la pantalla haya cambiado.
      fijado.current ??= delToque.current;
      const pedido = fijado.current;
      if (pedido === null) throw new Error("Sin pedido fijado");
      const delPedido = typeof pedido["cuentaId"] === "string" ? pedido["cuentaId"] : undefined;
      const suId = recordar?.id ?? delPedido;
      if (recordar !== undefined && llave !== undefined && suId !== undefined) {
        enviado.current = suId;
        mirar(suId);
        const { operacion, rotulo, total } = recordar;
        anotarPendiente({ id: suId, llave, operacion, clave, pedido, mandar, rotulo, total });
      }
      // Lo que lance (red cortada) es «incierto» y se reintenta con la misma clave y el mismo pedido.
      const respuesta = await mandar({ ...pedido, claveIdempotencia: clave });
      if (!respuesta.ok && respuesta.error.presentacion === "INESPERADO") {
        setInesperado(respuesta.error);
        throw new Error("Resultado inesperado: se reintenta con la misma clave");
      }
      fijado.current = null;
      setInesperado(null);
      if (suId !== undefined) resolverPendiente(suId, respuesta.ok ? "HECHO" : "RECHAZADO");
      return respuesta.ok
        ? { ok: true, valor: respuesta.dato }
        : { ok: false, rechazo: respuesta.error };
    },
  });

  return {
    envio,
    inesperado,
    resolver: () => {
      if (envio.enCurso) return;
      fijado.current = null;
      setInesperado(null);
      if (enviado.current !== null) resolverPendiente(enviado.current, "HECHO");
      envio.resuelto();
    },
    enviar: (pedido) => {
      delToque.current = pedido;
      envio.enviar();
    },
  };
}

/** Cuando la persona cambia `eleccion` (la caja), el rechazo del intento anterior ya no corresponde y se saca. Lo incierto y lo hecho no se tocan. */
export function useOlvidarElRechazo<R>(
  eleccion: string | undefined,
  envio: EnvioConClave<R, ErrorPublico>,
): void {
  const anterior = useRef(eleccion);
  const rechazado = envio.estado.tipo === "rechazado";
  const { reiniciar } = envio;
  useEffect(() => {
    if (anterior.current === eleccion) return;
    anterior.current = eleccion;
    if (rechazado) reiniciar();
  }, [eleccion, rechazado, reiniciar]);
}
