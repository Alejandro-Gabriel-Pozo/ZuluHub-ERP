import { nombreDeAccionDeRol } from "./nombre-de-accion-de-rol";
import type { FuenteDeTexto } from "./uso-y-fuente-de-texto";

/** Los nombres de los tres permisos sobre lo que hizo otra persona en la caja (dueño, 29/12/2026, DEC-CAJ-173). */
const FUENTE: FuenteDeTexto = { decision: "DEC-CAJ-173" };

export const TEXTOS_DE_ACCIONES_SOBRE_LO_DE_OTROS = {
  "roles.accion.sesiones_caja.cerrar_de_otros": nombreDeAccionDeRol(
    "Cerrar la caja de otra persona",
    undefined,
    FUENTE,
  ),
  "roles.accion.sesiones_caja.cancelar_cierre_de_otros": nombreDeAccionDeRol(
    "Cancelar el cierre de otra persona",
    undefined,
    FUENTE,
  ),
  "roles.accion.cobros.corregir_medio_de_otros": nombreDeAccionDeRol(
    "Corregir el medio de pago de un cobro de otra persona",
    undefined,
    FUENTE,
  ),
} as const;
