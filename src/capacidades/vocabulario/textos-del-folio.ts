import type { FuenteDeTexto } from "./uso-y-fuente-de-texto";

/**
 * Los textos del folio abierto (prefijo `reservas.folio.`): por qué la cuenta de una estadía sigue abierta. SUPUESTO (DEC-RES-175): van a la hoja del dueño. Quién los consume lo declara su ficha.
 */
const DEL_FOLIO: FuenteDeTexto = { decision: "DEC-RES-175" };
const texto = (porDefecto: string) =>
  ({ porDefecto, usos: ["DE_FICHA"], fuente: DEL_FOLIO }) as const;

export const TEXTOS_DEL_FOLIO = {
  "reservas.folio.a_favor": texto("A favor del cliente"),
  "reservas.folio.factura_pendiente": {
    ...texto("Facturado a {cliente}, factura {numero}: pendiente"),
    marcadores: ["cliente", "numero"],
  },
  "reservas.folio.pendiente_a_cuenta": texto("Facturado a cuenta: pendiente"),
  "reservas.folio.resto_a_cuenta": texto("El resto está a cuenta"),
  "reservas.folio.ver_factura": texto("Ver factura"),
} as const;
