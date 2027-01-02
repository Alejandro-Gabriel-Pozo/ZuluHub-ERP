import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";

const COINCIDE = {
  EMAIL: "reservas.cobro.mismo_email",
  TELEFONO: "reservas.cobro.mismo_telefono",
  NOMBRE: "reservas.cobro.mismo_nombre",
} as const;

const TERMINA = {
  TELEFONO: "reservas.cobro.telefono_termina",
  DOCUMENTO: "reservas.cobro.documento_termina",
} as const;

type FichaParecida = Readonly<{
  coincide: readonly (keyof typeof COINCIDE)[];
  pistas: readonly (
    | Readonly<{ tipo: keyof typeof TERMINA; termina: string }>
    | Readonly<{ tipo: "EMAIL"; email: string }>
  )[];
}>;

/** En qué se parece una ficha («mismo teléfono, teléfono termina en 0101»): la dicen el cobro y las consultas. */
export function porQueSeParece(ficha: FichaParecida): string {
  return [
    ...ficha.coincide.map((c) => texto({}, COINCIDE[c])),
    ...ficha.pistas.map((p) =>
      p.tipo === "EMAIL" ? p.email : texto({}, TERMINA[p.tipo], { digitos: p.termina }),
    ),
  ].join(", ");
}
