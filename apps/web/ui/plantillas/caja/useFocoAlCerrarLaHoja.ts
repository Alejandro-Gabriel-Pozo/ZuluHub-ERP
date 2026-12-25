import { useRef } from "react";
import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";

/** El botón que abrió la hoja, por el texto que muestra. */
const TEXTO_DEL_BOTON = {
  anular: "ventas.ticket.anular",
  devolver: "ventas.ticket.devolver",
} as const;
type Hoja = keyof typeof TEXTO_DEL_BOTON;

/**
 * A dónde va el foco al cerrarse una hoja («Anular» o «Devolver») de una tarjeta: la hoja reemplaza a los botones, así que sin esto el foco cae al `<body>` y quien usa teclado o lector de pantalla
 * vuelve al principio. Al cancelar vuelve al botón que la abrió (es un botón nuevo: se lo busca en la tarjeta); al confirmar queda en la tarjeta (con `tabIndex={-1}`).
 */
export function useFocoAlCerrarLaHoja() {
  const pendiente = useRef<Readonly<{ id: string; boton: Hoja | null }> | null>(null);
  return {
    alCancelar: (id: string, hoja: Hoja) => {
      pendiente.current = { id, boton: hoja };
    },
    alConfirmar: (id: string) => {
      pendiente.current = { id, boton: null };
    },
    /** El `ref` de la tarjeta `id`: React lo llama con la tarjeta ya redibujada sin la hoja. */
    tarjeta: (id: string) => (elemento: HTMLElement | null) => {
      const destino = pendiente.current;
      if (elemento === null || destino?.id !== id) return;
      pendiente.current = null;
      if (destino.boton === null) {
        elemento.focus();
        return;
      }
      const rotulo = texto({}, TEXTO_DEL_BOTON[destino.boton]);
      [...elemento.querySelectorAll("button")].find((b) => b.textContent === rotulo)?.focus();
    },
  };
}
