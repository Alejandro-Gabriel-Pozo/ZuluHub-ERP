"use client";

import { useId, type ReactNode } from "react";
import estilos from "./Boton.module.css";

export type PropsDeBoton = Readonly<{
  /** El texto del botón, ya resuelto: dice el verbo («Cobrar $ 12.345,00»), no «Aceptar». */
  children: ReactNode;
  variante?: "primaria" | "secundaria" | "peligro";
  tipo?: "button" | "submit";
  alTocar?: (() => void) | undefined;
  deshabilitado?: boolean;
  /** Por qué no se puede tocar. Se ve junto al botón y lo describe para el lector de pantalla. */
  motivo?: string | undefined;
  /** El id del motivo que este botón escribe, para que otro botón apagado por lo mismo lo use en `descritoPor`. */
  idDelMotivo?: string | undefined;
  /** El id de un motivo ya escrito en otra parte (se dice una sola vez por pantalla): describe este botón sin repetirlo. */
  descritoPor?: string | undefined;
  /** Mientras envía el botón no se puede volver a tocar y dice `textoEnviando` («Enviando…»). */
  enviando?: boolean;
  textoEnviando?: string | undefined;
  ancho?: "auto" | "completo";
  /** Un botón que se enciende y se apaga («Conforme»): dice su estado al lector de pantalla (`aria-pressed`). Sin él, es un botón común. */
  presionado?: boolean | undefined;
  /** Lo que dice el lector de pantalla cuando el texto a la vista se repite en varias filas («Descargar» + el archivo). Empieza con ese mismo texto. */
  nombreAccesible?: string | undefined;
}>;

export function Boton({
  children,
  variante = "primaria",
  tipo = "button",
  alTocar,
  deshabilitado = false,
  motivo,
  idDelMotivo: idPedido,
  descritoPor,
  enviando = false,
  textoEnviando,
  ancho = "auto",
  presionado,
  nombreAccesible,
}: PropsDeBoton) {
  const idPropio = useId();
  const idDelMotivo = idPedido ?? idPropio;
  const hayMotivo = motivo !== undefined && motivo !== "";
  return (
    <span className={estilos["envoltura"]} data-ancho={ancho}>
      <button
        type={tipo}
        className={estilos["boton"]}
        data-variante={variante}
        disabled={deshabilitado}
        // Enviando: no se usa `disabled` para no perder el foco; el toque se ignora y se anuncia.
        aria-disabled={enviando ? "true" : undefined}
        aria-busy={enviando ? "true" : undefined}
        aria-pressed={presionado}
        aria-label={nombreAccesible}
        aria-describedby={hayMotivo ? idDelMotivo : descritoPor}
        onClick={(evento) => {
          if (enviando) {
            evento.preventDefault();
            return;
          }
          alTocar?.();
        }}
      >
        {enviando && textoEnviando !== undefined ? textoEnviando : children}
      </button>
      {hayMotivo ? (
        <span id={idDelMotivo} className={estilos["motivo"]}>
          {motivo}
        </span>
      ) : null}
    </span>
  );
}
