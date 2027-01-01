import type { FuenteDeTexto } from "./uso-y-fuente-de-texto";

/**
 * Los textos de la pantalla «Cargar reserva» de Reservas (prefijo `reservas.cargar_reserva.`): salen de la maqueta v1 (artifact Wi4Dsgjag47refHGmcjtHg) que el dueño aprobó, con el inventario que
 * aceptó la orquestadora el 12/12/2026 (DEC-RES-043, por confirmar). Lo que la maqueta repite de otras pantallas se reusa de su clave («Titular», «Teléfono», «Email», «Tipo de documento»,
 * «Nota», «Habitación», «Entrada», «Salida», «Producto», «Cama», «Importe», «Agregar habitación», «Quitar», «Guardar», «Cancelar», «Habitaciones», «1 noche» y «{n} noches»): acá solo está lo propio.
 * «Adultos» y «Menores» no existían como rótulo suelto (solo «Adultos como máximo»): la maqueta los trae como campo de cada habitación. Quién los consume lo declara la ficha
 * (`ficha-de-cargar-reserva.ts`): `usos: ["DE_FICHA"]`.
 */
const DE_LA_MAQUETA_V1: FuenteDeTexto = { decision: "DEC-RES-043" };
const de = (porDefecto: string) =>
  ({ porDefecto, usos: ["DE_FICHA"], fuente: DE_LA_MAQUETA_V1 }) as const;
/** El aviso de huésped recurrente: pedido del dueño del 12/12/2026 (DEC-RES-045, por confirmar); el texto es el único nuevo. */
const DEL_AVISO_DE_HUESPED: FuenteDeTexto = { decision: "DEC-RES-045" };
/** Lo que falta para cargar una reserva: respuesta del dueño del 22/12/2026, «6. A» (DEC-RES-074). */
const DE_LO_QUE_FALTA: FuenteDeTexto = { decision: "DEC-RES-074" };

/** Ningún mensaje deja sin salida (DEC-PAN-138): los textos nuevos son SUPUESTO (DEC-RES-171). */
const DE_LOS_MENSAJES_CON_SALIDA: FuenteDeTexto = { decision: "DEC-RES-171" };

export const TEXTOS_DE_CARGAR_RESERVA = {
  "reservas.cargar_reserva.titulo": de("Cargar reserva"),
  "reservas.cargar_reserva.huesped": de("Huésped"),
  "reservas.cargar_reserva.habitacion_n": { ...de("Habitación {n}"), marcadores: ["n"] },
  "reservas.cargar_reserva.adultos": de("Adultos"),
  "reservas.cargar_reserva.menores": de("Menores"),
  "reservas.cargar_reserva.ocupantes": {
    ...de("Ocupantes: {n}. Plazas: {m}."),
    marcadores: ["n", "m"],
  },
  "reservas.cargar_reserva.huesped_ya_se_alojo": {
    porDefecto: "Este huésped ya se alojó antes",
    usos: ["DE_FICHA"],
    fuente: DEL_AVISO_DE_HUESPED,
  },
  "reservas.cargar_reserva.sin_camas": {
    porDefecto: "No se pueden elegir: {habitaciones}. Su armado no tiene camas.",
    usos: ["DE_FICHA"],
    fuente: DE_LOS_MENSAJES_CON_SALIDA,
    marcadores: ["habitaciones"],
  },
  "reservas.cargar_reserva.pedirlo": {
    porDefecto: "Pedíselo a alguien con el permiso «{permiso}».",
    usos: ["DE_FICHA"],
    fuente: DE_LOS_MENSAJES_CON_SALIDA,
    marcadores: ["permiso"],
  },
  "reservas.cargar_reserva.sin_armado": {
    porDefecto: "Ninguna habitación tiene un armado asignado.",
    usos: ["DE_FICHA"],
    fuente: DE_LO_QUE_FALTA,
  },
} as const;
