import type { ReactNode } from "react";
import estilos from "./Texto.module.css";

export type PropsDeTexto = Readonly<{
  children: ReactNode;
  /** La etiqueta HTML: la elige quien arma la pantalla según la jerarquía de títulos. */
  como?: "p" | "span" | "h1" | "h2" | "h3";
  variante?: "cuerpo" | "suave" | "chico" | "subtitulo" | "titulo";
  id?: string;
}>;

/** Texto con la tipografía de los tokens. El texto llega ya resuelto: acá no se arma ni se traduce. */
export function Texto({ children, como = "p", variante = "cuerpo", id }: PropsDeTexto) {
  const atributos = { className: estilos["texto"], "data-variante": variante, id };
  // Una etiqueta escrita por caso: un tag que sale de una variable no se puede analizar.
  switch (como) {
    case "p":
      return <p {...atributos}>{children}</p>;
    case "span":
      return <span {...atributos}>{children}</span>;
    case "h1":
      return <h1 {...atributos}>{children}</h1>;
    case "h2":
      return <h2 {...atributos}>{children}</h2>;
    case "h3":
      return <h3 {...atributos}>{children}</h3>;
  }
}
