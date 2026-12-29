"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  errorDeCodigo,
  type ErrorPublico,
  type Respuesta,
} from "../../../../../src/capacidades/experiencia/respuesta";
import { useMarcarSinConfirmar } from "../../patrones/envios-sin-confirmar";

/** El error que se muestra: el de la respuesta o, si el pedido ni llegó a una respuesta, que quedó sin confirmar (nunca «no permitida»: pudo haber entrado; DEC-VEN-166). */
export const ERROR_SIN_RESPUESTA: ErrorPublico = errorDeCodigo("SALON_ENVIO_SIN_RESPUESTA");

/** Una sola cosa a la vez en la ficha de la mesa: el pedido en vuelo, lo que volvió mal y el `ejecutar` que comparten todas sus acciones. */
export function useUnaAccionALaVez() {
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<ErrorPublico | null>(null);
  // También contra dos toques en el mismo instante (el estado se repinta tarde; la referencia no).
  const enVuelo = useRef(false);
  const router = useRouter();
  const sinConfirmar = error === ERROR_SIN_RESPUESTA;
  useMarcarSinConfirmar(ocupado || sinConfirmar);
  // Al volver la red se relee la mesa: lo que haya entrado se ve y no se carga dos veces.
  useEffect(() => {
    if (!sinConfirmar) return;
    const releer = () => {
      // Releída la mesa se ve qué entró: el aviso ya no dice nada (antes quedaba «Sin conexión» hasta la próxima acción).
      setError(null);
      router.refresh();
    };
    window.addEventListener("online", releer);
    return () => {
      window.removeEventListener("online", releer);
    };
  }, [sinConfirmar, router]);

  const ejecutar = async <R,>(
    accion: (pedido: unknown) => Promise<Respuesta<R>>,
    pedido: unknown,
    alTerminar: (dato: R) => void,
  ) => {
    if (enVuelo.current) return;
    enVuelo.current = true;
    setOcupado(true);
    setError(null);
    try {
      const respuesta = await accion(pedido);
      if (respuesta.ok) {
        alTerminar(respuesta.dato);
      } else {
        setError(respuesta.error);
      }
    } catch {
      setError(ERROR_SIN_RESPUESTA);
      // Con internet, el que no contestó fue el servidor: se relee ya, porque lo pedido pudo haber entrado.
      if (navigator.onLine) router.refresh();
    } finally {
      enVuelo.current = false;
      setOcupado(false);
    }
  };
  return { ocupado, error, setError, ejecutar };
}
