import type { UsoDeTexto } from "./uso-y-fuente-de-texto";

/** Los textos de «Deshacer una seña aplicada» en «Aplicar saldo a favor»: SUPUESTOS hasta la hoja del dueño (DEC-CCL-071). */
const DE: UsoDeTexto = {
  como: "FUNCION",
  archivo: "apps/web/ui/plantillas/cuenta-corriente/textos-de-saldo-a-favor.ts",
  nombre: "textosDeSaldoAFavor",
};
const ERROR: UsoDeTexto = {
  como: "FUNCION",
  archivo: "src/capacidades/experiencia/respuesta-de-reservas.ts",
  nombre: "CLAVES_DE_ERRORES_DE_RESERVAS",
};
const propuesto = (porDefecto: string, uso: UsoDeTexto) =>
  ({ porDefecto, usos: [uso] as const, fuente: { decision: "DEC-CCL-071" } }) as const;

export const TEXTOS_DE_SENA_APLICADA = {
  "cuenta_corriente.sena_aplicada.nombre": propuesto("Seña", DE),
  "cuenta_corriente.sena_aplicada.sin_vuelta": propuesto(
    "Después no vas a poder descontar esta seña de la misma factura.",
    DE,
  ),
  "cuenta_corriente.sena_aplicada.con_nota": propuesto(
    "Esta factura ya tiene una nota de crédito: la seña no se puede deshacer.",
    DE,
  ),
  "cuenta_corriente.sena_aplicada.ya_cambio": propuesto(
    "Otra persona ya cambió esta seña. Revisá cómo quedó.",
    ERROR,
  ),
  "cuenta_corriente.sena_aplicada.motivo_invalido": propuesto(
    "El motivo tiene que decir por qué, con palabras.",
    ERROR,
  ),
} as const;
