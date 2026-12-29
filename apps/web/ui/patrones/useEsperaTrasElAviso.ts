import { useLayoutEffect, useRef } from "react";
import { ESPERA_AL_ABRIR_EL_COBRO_MS } from "../plantillas/venta/useAperturaDelCobro.cliente";

/**
 * Cuando aparece un aviso que se confirma tocando otra vez, lo que se toque en el primer medio segundo no cuenta (la misma espera del cobro), y una tecla Enter sostenida tampoco: la confirmación es un acto aparte, después de leer.
 * Previene: que un doble toque o un Enter que quedó apretado confirme lo que nadie vio. Devuelve `enEspera()`. Chequeo: `PantallaDeNuevaCompra.test.tsx` y `HojaDeAnularCompra.test.tsx`.
 */
export function useEsperaTrasElAviso(aviso: object | null): () => boolean {
  const hasta = useRef(0);
  useLayoutEffect(() => {
    if (aviso === null) return;
    hasta.current = performance.now() + ESPERA_AL_ABRIR_EL_COBRO_MS;
    const sinRepetir = (evento: KeyboardEvent) => {
      if (evento.repeat && evento.key === "Enter") evento.preventDefault();
    };
    document.addEventListener("keydown", sinRepetir, true);
    return () => {
      document.removeEventListener("keydown", sinRepetir, true);
    };
  }, [aviso]);
  return () => performance.now() < hasta.current;
}
