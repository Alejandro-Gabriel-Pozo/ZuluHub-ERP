import { TEXTOS_DE_CUENTA_DE_ESTADIA } from "./textos-de-cuenta-de-estadia";
import { TEXTOS_DE_CONSUMOS_DE_LA_ESTADIA } from "./textos-de-consumos";
import { TEXTOS_DE_DESHACER } from "./textos-de-deshacer";
import { TEXTOS_DE_BLOQUEO_CON_RESERVAS } from "./textos-de-bloqueo-con-reservas";
import { TEXTOS_DE_BLOQUEO_POR_HORAS } from "./textos-de-bloqueo-por-horas";
import { TEXTOS_DE_TIPOS_DE_EMPRESA } from "./textos-de-tipos-de-empresa";
import { TEXTOS_DE_CARGAR_RESERVA } from "./textos-de-cargar-reserva";
import { TEXTOS_DE_LA_RESERVA } from "./textos-de-la-reserva";
import { TEXTOS_DE_TARIFAS } from "./textos-de-tarifas";
import { TEXTOS_DEL_CALENDARIO } from "./textos-del-calendario";
import { TEXTOS_DE_CUENTAS_ABIERTAS } from "./textos-de-cuentas-abiertas";
import { TEXTOS_DEL_FOLIO } from "./textos-del-folio";
import { TEXTOS_DE_HORARIO } from "./textos-de-horario";
import { TEXTOS_DE_POLITICA_DE_CANCELACION } from "./textos-de-politica-de-cancelacion";
import { TEXTOS_DE_RETENCION } from "./textos-de-retencion";
import { TEXTOS_DE_CONSULTAS } from "./textos-de-consultas";

/**
 * Los textos de las pantallas de Reservas que viven cada una en su archivo (`catalogo-reservas.ts` los suma con UN spread, porque ya está en el largo máximo de un archivo): el «Calendario», «Cargar reserva» y «Reserva».
 * Una pantalla nueva con su archivo de textos se suma acá, no en el catálogo.
 */
export const TEXTOS_DE_RESERVAS_POR_PANTALLA = {
  ...TEXTOS_DE_CONSUMOS_DE_LA_ESTADIA,
  ...TEXTOS_DE_TIPOS_DE_EMPRESA,
  ...TEXTOS_DE_BLOQUEO_CON_RESERVAS,
  ...TEXTOS_DE_BLOQUEO_POR_HORAS,
  ...TEXTOS_DE_DESHACER,
  ...TEXTOS_DEL_CALENDARIO,
  ...TEXTOS_DE_CARGAR_RESERVA,
  ...TEXTOS_DE_LA_RESERVA,
  ...TEXTOS_DE_TARIFAS,
  ...TEXTOS_DE_POLITICA_DE_CANCELACION,
  ...TEXTOS_DE_CUENTA_DE_ESTADIA,
  ...TEXTOS_DEL_FOLIO,
  ...TEXTOS_DE_HORARIO,
  ...TEXTOS_DE_CUENTAS_ABIERTAS,
  ...TEXTOS_DE_RETENCION,
  ...TEXTOS_DE_CONSULTAS,
} as const;
