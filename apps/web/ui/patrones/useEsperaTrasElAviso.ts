import { useCallback, useEffect, useLayoutEffect, useRef } from "react";

/** Lo que no cuenta después de que aparece algo que se confirma tocando otra vez (decisión 171; DEC-COM-287). */
export const ESPERA_ANTES_DE_CONFIRMAR_MS = 500;

/**
 * El ÚNICO mecanismo de esa espera: `empezar()` la abre y `enEspera.current` dice si sigue. Guarda síncrona, no estado: se lee en el mismo toque.
 */
export function useEsperaDeConfirmacion() {
  const enEspera = useRef(false);
  const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (temporizador.current !== null) clearTimeout(temporizador.current);
    },
    [],
  );
  const empezar = useCallback(() => {
    enEspera.current = true;
    if (temporizador.current !== null) clearTimeout(temporizador.current);
    temporizador.current = setTimeout(() => {
      enEspera.current = false;
    }, ESPERA_ANTES_DE_CONFIRMAR_MS);
  }, []);
  return { enEspera, empezar };
}

/**
 * Cuando aparece un aviso que se confirma tocando otra vez, abre la espera y además no deja que una tecla Enter sostenida cuente: la confirmación es un acto aparte, después de leer.
 * Previene: que un doble toque o un Enter que quedó apretado confirme lo que nadie vio. Devuelve `enEspera()`. Chequeo: `PantallaDeNuevaCompra.test.tsx` y `HojaDeAnularCompra.test.tsx`.
 */
export function useEsperaTrasElAviso(aviso: object | null): () => boolean {
  const { enEspera, empezar } = useEsperaDeConfirmacion();
  useLayoutEffect(() => {
    if (aviso === null) return;
    empezar();
    const sinRepetir = (evento: KeyboardEvent) => {
      if (evento.repeat && evento.key === "Enter") evento.preventDefault();
    };
    document.addEventListener("keydown", sinRepetir, true);
    return () => {
      document.removeEventListener("keydown", sinRepetir, true);
    };
  }, [aviso, empezar]);
  return () => enEspera.current;
}
