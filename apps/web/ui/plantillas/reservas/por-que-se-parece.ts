import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import type { ClienteParecido } from "../../../../../src/modulos/clientes/publico";

const COINCIDE = {
  EMAIL: "reservas.cobro.mismo_email",
  TELEFONO: "reservas.cobro.mismo_telefono",
  NOMBRE: "reservas.cobro.mismo_nombre",
} as const;

const TERMINA = {
  TELEFONO: "reservas.cobro.telefono_termina",
  DOCUMENTO: "reservas.cobro.documento_termina",
} as const;

/** En qué se parece una ficha («mismo teléfono, teléfono termina en 0101»): la dicen el cobro y las consultas. */
export function porQueSeParece(ficha: Pick<ClienteParecido, "coincide" | "pistas">): string {
  return [
    ...ficha.coincide.map((c) => texto({}, COINCIDE[c])),
    ...ficha.pistas.map((p) =>
      p.tipo === "EMAIL" ? p.email : texto({}, TERMINA[p.tipo], { digitos: p.termina }),
    ),
  ].join(", ");
}
