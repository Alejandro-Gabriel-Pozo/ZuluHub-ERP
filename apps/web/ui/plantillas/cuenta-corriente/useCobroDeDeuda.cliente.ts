import { useCallback, useEffect, useRef, useState } from "react";
import type { ErrorPublico, Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import { useEnLinea } from "../../patrones/useEnLinea";

/**
 * El envío de «Cobrar deuda» (dueño, 25/12: un mismo intento no puede cobrar dos veces, aunque cambie lo marcado). Las reglas:
 *  - UNA clave por intento. Se guarda en el dispositivo ANTES de mandar y se conserva hasta saber la respuesta: sobrevive a recargar y a cerrar la pestaña.
 *  - Sin respuesta (corte, error inesperado) NO se vuelve a cobrar: primero se le pregunta al servidor si ese cobro entró. Si entró, se muestra; si no, recién entonces se puede cobrar, con la MISMA
 *    clave (así, aunque el primer pedido llegue tarde, el servidor admite uno solo).
 *  - Ante un rechazo también se pregunta: la clave pudo haber entrado con otro contenido; en ese caso se muestra el cobro que entró.
 * Previene: dos cobros por un corte de red, una recarga o un cambio de marcas. Si el almacenamiento falla (ventana privada), la clave vive solo mientras la pantalla esté abierta.
 */
export type EstadoDelCobroDeDeuda<R> =
  | Readonly<{ tipo: "reposo" }>
  /** Se mandó, no hubo respuesta y el cobro todavía no figura (puede llegar tarde): se dice, y se vuelve a cobrar con la MISMA clave, así entra uno solo. */
  | Readonly<{ tipo: "no_entro" }>
  | Readonly<{ tipo: "enviando" }>
  /** No se sabe si entró: se está preguntando. No se puede cobrar. */
  | Readonly<{ tipo: "averiguando" }>
  /** `yaEstaba`: el cobro había entrado antes (se averiguó), no es la respuesta de este envío. */
  | Readonly<{ tipo: "hecho"; valor: R; yaEstaba: boolean }>
  | Readonly<{ tipo: "rechazado"; rechazo: ErrorPublico }>;

export type CobroPreguntado<R> = Readonly<{ entro: false }> | Readonly<{ entro: true; valor: R }>;

const PREFIJO = "pedernal:intento-de-cobro:";

const leerClave = (de: string): string | null => {
  try {
    return localStorage.getItem(PREFIJO + de);
  } catch {
    return null;
  }
};
const guardarClave = (de: string, clave: string | null): void => {
  try {
    if (clave === null) localStorage.removeItem(PREFIJO + de);
    else localStorage.setItem(PREFIJO + de, clave);
  } catch {
    // Sin almacenamiento la clave queda en memoria: alcanza para reintentos sin recargar.
  }
};

export function useCobroDeDeuda<R>(opciones: {
  /** De qué es el intento (empresa y cliente): con eso se guarda la clave. */
  intentoDe: string;
  mandar: (pedido: unknown) => Promise<Respuesta<R>>;
  preguntar: (claveIdempotencia: string) => Promise<Respuesta<CobroPreguntado<R>>>;
  esperaEntreVerificacionesMs?: number | undefined;
}) {
  const { intentoDe, esperaEntreVerificacionesMs = 2000 } = opciones;
  const enLinea = useEnLinea();
  const [estado, setEstado] = useState<EstadoDelCobroDeDeuda<R>>({ tipo: "reposo" });
  // Cuenta las preguntas sin respuesta: cada una vuelve a programar la siguiente.
  const [intentos, setIntentos] = useState(0);
  const clave = useRef<string | null>(null);
  const ocupado = useRef(false);
  const ultimas = useRef(opciones);
  useEffect(() => {
    ultimas.current = opciones;
  });

  const terminar = useCallback(
    (siguiente: EstadoDelCobroDeDeuda<R>) => {
      clave.current = null;
      guardarClave(intentoDe, null);
      setEstado(siguiente);
    },
    [intentoDe],
  );

  /** Pregunta si la clave pendiente entró; `alNoEntrar` dice qué hacer si no. */
  const averiguar = useCallback(
    async (alNoEntrar: () => void) => {
      const pendiente = clave.current;
      if (pendiente === null) return;
      setEstado({ tipo: "averiguando" });
      let respuesta: Respuesta<CobroPreguntado<R>>;
      try {
        respuesta = await ultimas.current.preguntar(pendiente);
      } catch {
        setIntentos((n) => n + 1);
        return;
      }
      if (!respuesta.ok) {
        if (respuesta.error.presentacion === "INESPERADO") {
          setIntentos((n) => n + 1);
        } else {
          // No se puede preguntar (sin permiso): se dice, y la clave se conserva.
          setEstado({ tipo: "rechazado", rechazo: respuesta.error });
        }
        return;
      }
      if (respuesta.dato.entro) {
        terminar({ tipo: "hecho", valor: respuesta.dato.valor, yaEstaba: true });
      } else {
        alNoEntrar();
      }
    },
    [terminar],
  );

  // Al abrir: si quedó un intento sin respuesta, primero se averigua.
  useEffect(() => {
    const pendiente = leerClave(intentoDe);
    if (pendiente === null) return;
    // La clave queda tomada ya (un envío la reusa); la pregunta sale en la vuelta siguiente.
    clave.current = pendiente;
    const temporizador = setTimeout(() => {
      void averiguar(() => {
        setEstado({ tipo: "reposo" });
      });
    }, 0);
    return () => {
      clearTimeout(temporizador);
    };
  }, [intentoDe, averiguar]);

  // Sin respuesta a la pregunta: se repite mientras haya conexión.
  useEffect(() => {
    if (intentos === 0 || !enLinea) return;
    const temporizador = setTimeout(() => {
      void averiguar(() => {
        setEstado({ tipo: "no_entro" });
      });
    }, esperaEntreVerificacionesMs);
    return () => {
      clearTimeout(temporizador);
    };
  }, [intentos, enLinea, esperaEntreVerificacionesMs, averiguar]);

  const enviar = useCallback(
    (pedido: Readonly<Record<string, unknown>>) => {
      if (ocupado.current || !navigator.onLine) return;
      ocupado.current = true;
      clave.current ??= crypto.randomUUID();
      guardarClave(intentoDe, clave.current);
      setEstado({ tipo: "enviando" });
      void (async () => {
        try {
          let respuesta: Respuesta<R> | null = null;
          try {
            respuesta = await ultimas.current.mandar({
              ...pedido,
              claveIdempotencia: clave.current,
            });
          } catch {
            respuesta = null;
          }
          if (
            respuesta === null ||
            (!respuesta.ok && respuesta.error.presentacion === "INESPERADO")
          ) {
            await averiguar(() => {
              setEstado({ tipo: "no_entro" });
            });
          } else if (respuesta.ok) {
            terminar({ tipo: "hecho", valor: respuesta.dato, yaEstaba: false });
          } else {
            const rechazo = respuesta.error;
            await averiguar(() => {
              terminar({ tipo: "rechazado", rechazo });
            });
          }
        } finally {
          ocupado.current = false;
        }
      })();
    },
    [intentoDe, averiguar, terminar],
  );

  return { estado, enviar, enLinea };
}
