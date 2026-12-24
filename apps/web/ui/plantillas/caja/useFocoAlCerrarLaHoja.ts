import { useRef } from "react";
import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";

/**
 * A dónde va el foco al cerrarse la hoja «Anular» de una tarjeta: la hoja reemplaza al botón, así que sin esto el foco cae al `<body>` y quien usa teclado o lector de pantalla vuelve al principio.
 * Al cancelar vuelve a «Anular» (es un botón nuevo: se lo busca en la tarjeta); al anular, que ya no tiene botón, queda en la tarjeta (con `tabIndex={-1}`).
 */
export function useFocoAlCerrarLaHoja() {
  const pendiente = useRef<Readonly<{ id: string; a: "boton" | "tarjeta" }> | null>(null);
  return {
    alCancelar: (id: string) => {
      pendiente.current = { id, a: "boton" };
    },
    alAnular: (id: string) => {
      pendiente.current = { id, a: "tarjeta" };
    },
    /** El `ref` de la tarjeta `id`: React lo llama con la tarjeta ya redibujada sin la hoja. */
    tarjeta: (id: string) => (elemento: HTMLElement | null) => {
      const destino = pendiente.current;
      if (elemento === null || destino?.id !== id) return;
      pendiente.current = null;
      const anular = texto({}, "ventas.ticket.anular");
      const boton = [...elemento.querySelectorAll("button")].find((b) => b.textContent === anular);
      (destino.a === "boton" ? boton : elemento)?.focus();
    },
  };
}
