import { createContext } from "react";
import type { ErrorPublico } from "../../../../src/capacidades/experiencia/respuesta";

/** Lo que contesta «Ver si entró»: solo pregunta, nunca reenvía (dueño, 28/12/2026; DEC-VEN-170). */
export type ResultadoDeRevisar =
  | Readonly<{ tipo: "ENTRO" | "NO_FIGURA" | "SIN_RESPUESTA" }>
  | Readonly<{ tipo: "RECHAZADA"; error: ErrorPublico }>;

/** La declara quien sabe preguntar por lo que se mandó (la pantalla de cobro); sin ella no hay botón. */
export const RevisarSiEntro = createContext<(() => Promise<ResultadoDeRevisar>) | undefined>(
  undefined,
);
