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
  // Textos literales del dueño (26/12/2026): antes de anular el ticket de una mesa.
  "ventas.ticket.anular_parte_dividida": {
    porDefecto:
      "Es una parte de una mesa dividida. Si la anulás, no vas a poder volver a cobrarla desde la mesa.",
    largoMaximo: 160,
    usos: USO,
    fuente: { decision: "DEC-VEN-156" },
  },
  "ventas.ticket.anular_mesa_entera": {
    porDefecto: "Si anulás este cobro, la mesa no se vuelve a abrir.",
    usos: USO,
    fuente: { decision: "DEC-VEN-161" },
  },
  // Segunda oración de los dos avisos; no se agrega con un plato compartido en la cuenta.
  "ventas.ticket.para_volver_a_cobrarla": {
    porDefecto: "Para volver a cobrarla, hacé una venta nueva en Venta rápida.",
    usos: USO,
    fuente: { decision: "DEC-VEN-161" },
  },
  // Texto literal del dueño (26/12/2026, acta A-79, punto 7): reemplaza a la segunda oración cuando hay un plato compartido.
  "ventas.ticket.plato_compartido_stock": {
    porDefecto:
      "Es parte de un plato compartido. Si lo volvés a vender, avisale a quien controla el stock: puede descontarse dos veces.",
    largoMaximo: 160,
    usos: USO,
    fuente: { decision: "DEC-STK-031" },
  },
  // Texto literal del dueño (26/12/2026, acta A-78, punto 7): la red se cortó y no se sabe si la anulación entró.
  "ventas.ticket.anular_sin_respuesta": {
    porDefecto:
      "Todavía no figura la anulación. Volvé a tocar “Anular”: si la anterior entró, no se anula dos veces.",
    largoMaximo: 120,
    usos: USO,
    fuente: { decision: "DEC-VEN-164" },
  },
  // Texto literal del dueño (22/12/2026, pregunta 13): aviso al devolver a una tarjeta desde «Anular».
  // Dueño, 29/12/2026 (punto 57): «Anular y avisar» y ofrecer volver a mostrar el producto.
  "ventas.ticket.stock_a_oculto": {
    porDefecto:
      "El stock volvió a productos ocultos: {productos}. Podés volver a mostrarlos desde su ficha, o avisale a quien administra el catálogo.",
    largoMaximo: 160,
    marcadores: ["productos"],
    usos: USO,
    fuente: { decision: "DEC-STK-041" },
  },
  "ventas.ticket.reverso_en_posnet": {
    porDefecto: "Solo lo registra: el reverso se hace en el posnet",
    usos: USO,
    fuente: { decision: "DEC-VEN-120" },
  },
  // Parte del cobro ya se devolvió por un medio con que no se cobró: anular no adivina el resto (DEC-PAN-138: dice cómo seguir).
  "ventas.error.devolucion_previa_por_otro_medio": {
    porDefecto:
      "Ya se devolvió una parte por otro medio. Devolvé el resto con «Devolver», en la ficha del ticket, y después anulalo.",
    largoMaximo: 160,
    usos: [
      {
        como: "FUNCION",
        archivo: "src/composicion/errores-de-cobrar.ts",
        nombre: "traducirErrorDeCobrar",
      },
    ],
    fuente: { decision: "DEC-VEN-195" },
  },
} as const;
