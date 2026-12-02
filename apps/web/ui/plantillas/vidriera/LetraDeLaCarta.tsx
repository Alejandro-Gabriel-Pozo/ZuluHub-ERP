import type { ReactNode } from "react";
import estilos from "./LetraDeLaCarta.module.css";

/** Pone la letra base de la carta a lo que envuelve. Lo usa la página de un producto; la carta la pone en su raíz con la misma clase. */
export function LetraDeLaCarta({ children }: Readonly<{ children: ReactNode }>) {
  return <div className={estilos["base"]}>{children}</div>;
}

/** La clase de la letra base, para una raíz que ya es un elemento propio. */
export const CLASE_DE_LETRA_DE_LA_CARTA = estilos["base"] ?? "";
