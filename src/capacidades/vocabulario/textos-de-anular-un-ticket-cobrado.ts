/** Los textos de anular un ticket COBRADO (VFCP-9 y DEC-VEN-120), en su archivo para que el de ventas no pase de 400 líneas; el catálogo de ventas los incluye en el mismo lugar. */
const USO = [
  {
    como: "FUNCION",
    archivo: "apps/web/ui/plantillas/cobrar/textos-de-cobrar.ts",
    nombre: "textosDeCobrar",
  },
] as const;
const VFCP_9 = { decision: "DEC-VEN-100" } as const;

export const TEXTOS_DE_ANULAR_UN_TICKET_COBRADO = {
  // Los cuatro de VFCP-9 los aprobó el dueño el 05/12/2026 (maqueta `anular-ticket-cobrado.html`).
  "ventas.ticket.anular_y_devolver": {
    porDefecto: "Anular y devolver el dinero",
    usos: USO,
    fuente: VFCP_9,
  },
  "ventas.ticket.devuelto_en_parte_antes": {
    porDefecto: "Devuelto en parte antes",
    usos: USO,
    fuente: VFCP_9,
  },
  "ventas.ticket.se_devuelve_en_caja": {
    porDefecto: "Se devuelve en caja:",
    usos: USO,
    fuente: VFCP_9,
  },
  "ventas.ticket.abrir_la_caja_para_devolver": {
    porDefecto: "Hay que abrir la caja para devolver el dinero.",
    usos: USO,
    fuente: VFCP_9,
  },
  // Texto literal del dueño (26/12/2026): antes de anular el ticket de una parte de una mesa dividida.
  "ventas.ticket.anular_parte_dividida": {
    porDefecto:
      "Es una parte de una mesa dividida. Si la anulás, no vas a poder volver a cobrarla desde la mesa.",
    largoMaximo: 160,
    usos: USO,
    fuente: { decision: "DEC-VEN-156" },
  },
  // Texto literal del dueño (22/12/2026, pregunta 13): aviso al devolver a una tarjeta desde «Anular».
  "ventas.ticket.reverso_en_posnet": {
    porDefecto: "Solo lo registra: el reverso se hace en el posnet",
    usos: USO,
    fuente: { decision: "DEC-VEN-120" },
  },
} as const;
