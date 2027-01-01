import type { FuenteDeTexto } from "./uso-y-fuente-de-texto";

/**
 * Los textos de la pantalla «Reserva» de Reservas (prefijo `reservas.reserva.`): salen de la maqueta v1 que el dueño aprobó (artifact BsLjgELmycG9VnkWYrcLXc), con el inventario que quedó asentado en
 * DEC-RES-046 (por confirmar). Lo que la maqueta repite de otras pantallas se reusa de su clave («Huésped», «Titular», «Teléfono», «Email», «Tipo de documento», «Número de documento», «Nota»,
 * «Habitación», «Entrada», «Salida», «Producto», «Cama», «Adultos», «Menores», «Confirmada», «En la casa», «Finalizada», «Cancelar», «Motivo», «Volver», «1 noche» y «{n} noches»): acá solo está
 * lo propio. «Registrar salida» ya existe en Caja (`caja.salida.registrar`, de otra pantalla y otro módulo): se crea la de Reservas con el mismo texto. Quién los consume lo declara la ficha
 * (`ficha-de-reserva.ts`): `usos: ["DE_FICHA"]`.
 */
const DE_LA_MAQUETA_V1: FuenteDeTexto = { decision: "DEC-RES-046" };
/** «Crear cliente a partir de este huésped»: el único texto nuevo de DEC-RES-048 (pedido del dueño, transmitido por la orquestadora el 13/12/2026; fila 173 aceptada por ella). */
const DE_CREAR_CLIENTE: FuenteDeTexto = { decision: "DEC-RES-048" };
/** Modificar una habitación (DEC-RES-049): «Reprogramar», «Cambiar producto» y «Vincular cliente» (maqueta RikdBum13PRv2GZw6bks5x, aprobada por el dueño el 13/12/2026: «Aprobadas las dos maquetas») y la confirmación del vínculo, que pidió la orquestadora por delegación (fila 173). */
const DE_MODIFICAR: FuenteDeTexto = { decision: "DEC-RES-049" };
const deModificar = (porDefecto: string) =>
  ({ porDefecto, usos: ["DE_FICHA"], fuente: DE_MODIFICAR }) as const;
const de = (porDefecto: string) =>
  ({ porDefecto, usos: ["DE_FICHA"], fuente: DE_LA_MAQUETA_V1 }) as const;

/** «Poner precio»: textos que respondió el dueño (hoja 9); (DEC-RES-099, acta A-70). `{permiso}` es el nombre del permiso en la pantalla de roles. */
const DE_LA_HOJA_9: FuenteDeTexto = { decision: "DEC-RES-099" };
const delDueño = (porDefecto: string) =>
  ({ porDefecto, usos: ["DE_FICHA"], fuente: DE_LA_HOJA_9 }) as const;
const conPermiso = (porDefecto: string) =>
  ({ ...delDueño(porDefecto), marcadores: ["permiso"] }) as const;

export const TEXTOS_DE_LA_RESERVA = {
  // El botón de la seña: textos confirmados por el dueño (acta A-94, punto 10).
  "reservas.reserva.registrar_cobro": {
    porDefecto: "Registrar cobro",
    usos: ["DE_FICHA"],
    fuente: { decision: "DEC-RES-129" },
  },
  "reservas.reserva.poner_precio": delDueño("Poner precio"),
  "reservas.reserva.precio_a_mano": delDueño("A mano"),
  "reservas.reserva.total_parcial": delDueño("Total parcial"),
  "reservas.reserva.falta_tarifa": {
    ...conPermiso(
      "No hay una tarifa que sirva para estas noches. Pedile a alguien con el permiso «{permiso}» que la cargue.",
    ),
    largoMaximo: 120,
  },
  "reservas.reserva.sin_tarifa": {
    porDefecto: "No hay una tarifa que sirva para estas noches.",
    usos: ["DE_FICHA"],
    fuente: { decision: "DEC-RES-171" },
  },
  "reservas.reserva.tambien_a_mano": delDueño("También podés escribir el precio a mano."),
  "reservas.reserva.total_sin_precio": delDueño("Total de las noches sin precio"),
  "reservas.reserva.cero_es_cortesia": delDueño(
    "Para dejarlo en $ 0 usá «Dar una noche de cortesía».",
  ),
  "reservas.reserva.titulo": { ...de("Reserva N.º {numero}"), marcadores: ["numero"] },
  "reservas.reserva.ver_reserva": de("Ver reserva"),
  "reservas.reserva.registrar_entrada": de("Registrar entrada"),
  "reservas.reserva.registrar_salida": de("Registrar salida"),
  "reservas.reserva.no_se_presento": de("No se presentó"),
  "reservas.reserva.cancelar_habitacion": {
    porDefecto: "Cancelar habitación",
    usos: ["DE_FICHA"],
    fuente: { decision: "DEC-RES-083" },
  },
  "reservas.reserva.cancelada": de("Cancelada"),
  "reservas.reserva.crear_cliente": {
    porDefecto: "Crear cliente a partir de este huésped",
    usos: ["DE_FICHA"],
    fuente: DE_CREAR_CLIENTE,
  },
  "reservas.reserva.reprogramar": deModificar("Reprogramar"),
  "reservas.reserva.cambiar_producto": deModificar("Cambiar producto"),
  "reservas.reserva.vincular_cliente": deModificar("Vincular cliente"),
  "reservas.reserva.sena_pendiente": {
    porDefecto: "Pendiente de resolver",
    usos: ["DE_FICHA"],
    fuente: { decision: "DEC-RES-134" },
  },
  "reservas.reserva.pasaporte_sin_ficha": {
    porDefecto:
      "Con pasaporte la ficha no se crea sola. Si ya es cliente, usá «Vincular cliente» en la habitación; si no, crealo con el país.",
    usos: ["DE_FICHA"],
    fuente: { decision: "DEC-RES-166" },
    largoMaximo: 170,
  },
  "reservas.reserva.pasaporte_sin_permiso_de_crear": {
    porDefecto:
      "Con pasaporte la ficha no se crea sola. Si ya es cliente, vinculalo en la habitación; si no, pedíselo a alguien con el permiso «{permiso}».",
    usos: ["DE_FICHA"],
    fuente: { decision: "DEC-RES-166" },
    marcadores: ["permiso"],
    largoMaximo: 170,
  },
  "reservas.reserva.pasaporte_sin_permiso_de_editar": {
    porDefecto:
      "Con pasaporte la ficha no se crea sola. Pedíselo a alguien con el permiso «{permiso}».",
    usos: ["DE_FICHA"],
    fuente: { decision: "DEC-RES-166" },
    marcadores: ["permiso"],
    largoMaximo: 170,
  },
  "reservas.reserva.ficha_desactivada": {
    porDefecto:
      "Esta persona ya tiene una ficha desactivada. Pedile a quien administra los clientes que la active.",
    usos: ["DE_FICHA"],
    fuente: { decision: "DEC-RES-109" },
    largoMaximo: 120,
  },
  "reservas.reserva.vincular_pregunta": {
    ...deModificar("¿Vincular a {nombre}? No se puede deshacer."),
    marcadores: ["nombre"],
  },
} as const;
