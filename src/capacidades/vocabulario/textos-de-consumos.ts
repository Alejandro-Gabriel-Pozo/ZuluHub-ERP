import type { FuenteDeTexto, UsoDeTexto } from "./uso-y-fuente-de-texto";

/**
 * Los textos de «cargar a la habitación» en el cobro (mesa y venta rápida). Todos son del dueño: los de la hoja, aprobados el 25/12/2026 (DEC-RES-112); el del huésped que ya salió, literal del 24/12/2026
 * (acta A-69, DEC-RES-101).
 */
const APROBADOS: FuenteDeTexto = { decision: "DEC-RES-112" };
const DE_LA_HOJA: UsoDeTexto = {
  como: "FUNCION",
  archivo: "apps/web/ui/plantillas/cobrar/textos-de-cargar-a-la-habitacion.ts",
  nombre: "textosDeCargarALaHabitacion",
};

export const TEXTOS_DE_CONSUMOS = {
  "ventas.habitacion.cargar": {
    porDefecto: "Cargar a la habitación",
    usos: [DE_LA_HOJA],
    fuente: APROBADOS,
  },
  "ventas.habitacion.elegir": {
    porDefecto: "Elegí la habitación",
    usos: [DE_LA_HOJA],
    fuente: APROBADOS,
  },
  // Venta rápida sin caja: a propósito no carga a habitaciones (la mesa sí); la salida se dice acá (dueño, 25/12/2026).
  "ventas.habitacion.abri_la_caja": {
    porDefecto:
      "Para cobrar, primero abrí la caja. Si es para una habitación, cargalo desde una mesa.",
    largoMaximo: 120,
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/cobrar/textos-de-cobrar.ts",
        nombre: "textosDeCobrar",
      },
    ],
    fuente: { decision: "DEC-RES-113" },
  },
  // El estado de un ticket cargado y sin cobrar, en «Tickets del día» y en su ficha (dueño, 25/12/2026). Es solo cómo se muestra.
  "ventas.ticket.estado.cargado_a_la_habitacion": {
    porDefecto: "Cargado a la habitación {habitacion}",
    marcadores: ["habitacion"],
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/tickets-del-dia/textos-de-tickets-del-dia.ts",
        nombre: "textosDeTicketsDelDia",
      },
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/servicio/textos-del-servicio.ts",
        nombre: "textosDelServicio",
      },
    ],
    fuente: { decision: "DEC-RES-113" },
  },
  "ventas.habitacion.sin_huespedes": {
    porDefecto: "No hay huéspedes alojados.",
    usos: [DE_LA_HOJA],
    fuente: APROBADOS,
  },
  "ventas.habitacion.cargado": {
    porDefecto: "Cargado a la habitación {habitacion}.",
    marcadores: ["habitacion"],
    usos: [DE_LA_HOJA],
    fuente: APROBADOS,
  },
  "ventas.habitacion.sin_consumos": {
    porDefecto:
      "Esta habitación no permite cargar consumos. Cobralo en el momento o avisá a Recepción.",
    largoMaximo: 120,
    usos: [DE_LA_HOJA],
    fuente: { decision: "DEC-RES-113" },
  },
  // El mismo genérico ya aprobado, con su clave propia: es lo que se ve si este código llega a una pantalla que no es la hoja.
  "ventas.error.habitacion_ya_salio": {
    porDefecto: "Esta acción no está permitida",
    usos: [DE_LA_HOJA],
    fuente: APROBADOS,
  },
  "ventas.habitacion.ya_salio": {
    porDefecto: "La habitación {numero} ya registró la salida. Cobrá este consumo en el momento.",
    marcadores: ["numero"],
    largoMaximo: 120,
    usos: [DE_LA_HOJA],
    fuente: { decision: "DEC-RES-101" },
  },
} as const;

/** La etiqueta de la estadía; la junta el catálogo de Reservas (cada archivo del catálogo lleva el prefijo de su módulo). */
export const TEXTOS_DE_CONSUMOS_DE_LA_ESTADIA = {
  // La etiqueta del «sí o no» de la estadía (dueño, 24/12/2026, acta A-69).
  "reservas.consumos.permite": {
    porDefecto: "Permite cargar consumos a la habitación",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/reservas/modelo-de-la-reserva.ts",
        nombre: "armarLaReserva",
      },
    ],
    fuente: { decision: "DEC-RES-110" },
  },
  "reservas.consumos.falta_documento": {
    porDefecto: "Todavía no se pueden cargar consumos: falta el documento del cliente.",
    largoMaximo: 120,
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/reservas/modelo-de-la-reserva.ts",
        nombre: "armarLaReserva",
      },
    ],
    fuente: { decision: "DEC-RES-114" },
  },
} as const;
