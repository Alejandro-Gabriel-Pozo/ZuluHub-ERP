"use client";

import estilos from "./DetalleDeProducto.module.css";

export type PropsDeEnlaceALaGuia = Readonly<{
  texto: string;
  alAbrir: () => void;
}>;

/** El enlace «¿No conocés alguna? Ver la guía» de la tarjeta: un botón que abre la guía del Libro. */
export function EnlaceALaGuia({ texto, alAbrir }: PropsDeEnlaceALaGuia) {
  return (
    <button
      type="button"
      className={estilos["enlaceALaGuia"]}
      data-guia-enlace=""
      onClick={alAbrir}
    >
      <span>{texto}</span>
      <span aria-hidden="true">&gt;</span>
    </button>
  );
}
