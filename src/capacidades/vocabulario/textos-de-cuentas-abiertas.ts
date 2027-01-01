import type { FuenteDeTexto } from "./uso-y-fuente-de-texto";

/**
 * Los textos de «Cuentas abiertas» (prefijo `reservas.cuentas_abiertas.`). SUPUESTO (DEC-RES-178): van a la hoja del dueño. Quién los consume lo declara su ficha.
 */
const DE_LAS_CUENTAS: FuenteDeTexto = { decision: "DEC-RES-178" };
const texto = (porDefecto: string) =>
  ({ porDefecto, usos: ["DE_FICHA"], fuente: DE_LAS_CUENTAS }) as const;

export const TEXTOS_DE_CUENTAS_ABIERTAS = {
  "reservas.cuentas_abiertas.titulo": texto("Cuentas abiertas"),
  "reservas.cuentas_abiertas.vacio": texto("No hay cuentas abiertas de estadías que ya salieron."),
  "reservas.cuentas_abiertas.no_quedan": texto("No quedan más cuentas abiertas."),
  "reservas.cuentas_abiertas.quedan_viejas": texto("Quedan estadías más viejas por revisar."),
} as const;
