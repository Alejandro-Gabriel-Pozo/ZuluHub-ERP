/** Los textos de un envío sin confirmar: lo que se dice en la hoja, «Ver si entró» y «Sin confirmar». Los incluye `catalogo-ventas.ts`. */
const USO_DE_TEXTOS_DEL_ENVIO = {
  como: "FUNCION",
  archivo: "apps/web/ui/patrones/AvisoDeEnvio.tsx",
  nombre: "textosDelEnvio",
} as const;

export const TEXTOS_DE_VENTAS_DEL_ENVIO = {
  // Dueño, 28/12/2026 (textos de Diseño aprobados; DEC-VEN-168): lo que dice cada hoja mientras el envío no está confirmado.
  "ventas.envio.cobro_verificando": {
    porDefecto: "Verificando el cobro. Todavía no se sabe si entró.",
    largoMaximo: 130,
    usos: [USO_DE_TEXTOS_DEL_ENVIO],
    fuente: { decision: "DEC-VEN-168" },
  },
  "ventas.envio.cobro_no_figura": {
    porDefecto:
      "Todavía no figura el cobro. Volvé a tocar “Cobrar”: si el anterior entró, no se cobra dos veces.",
    largoMaximo: 130,
    usos: [USO_DE_TEXTOS_DEL_ENVIO],
    fuente: { decision: "DEC-VEN-168" },
  },
  "ventas.envio.ver_si_entro": {
    porDefecto: "Ver si entró",
    largoMaximo: 20,
    usos: [USO_DE_TEXTOS_DEL_ENVIO],
    fuente: { decision: "DEC-VEN-170" },
  },
  "ventas.envio.revisado_a_las": {
    porDefecto: "Revisado a las {hora}.",
    largoMaximo: 40,
    marcadores: ["hora"],
    usos: [USO_DE_TEXTOS_DEL_ENVIO],
    fuente: { decision: "DEC-VEN-170" },
  },
  "ventas.envio.pendiente": {
    porDefecto: "Sin confirmar",
    largoMaximo: 20,
    usos: [USO_DE_TEXTOS_DEL_ENVIO],
    fuente: { decision: "DEC-VEN-171" },
  },
  "ventas.envio.devolucion_verificando": {
    porDefecto: "Verificando la devolución. Todavía no se sabe si entró.",
    largoMaximo: 130,
    usos: [USO_DE_TEXTOS_DEL_ENVIO],
    fuente: { decision: "DEC-VEN-168" },
  },
  "ventas.envio.devolucion_no_figura": {
    porDefecto:
      "Todavía no figura la devolución. Volvé a tocar “Devolver”: si la anterior entró, no se devuelve dos veces.",
    largoMaximo: 130,
    usos: [USO_DE_TEXTOS_DEL_ENVIO],
    fuente: { decision: "DEC-VEN-168" },
  },
  "ventas.envio.anulacion_de_devolucion_verificando": {
    porDefecto: "Verificando la anulación de la devolución. Todavía no se sabe si entró.",
    largoMaximo: 130,
    usos: [USO_DE_TEXTOS_DEL_ENVIO],
    fuente: { decision: "DEC-VEN-168" },
  },
  "ventas.envio.anulacion_de_devolucion_no_figura": {
    porDefecto:
      "Todavía no figura la anulación de la devolución. Volvé a tocar “Anular”: si la anterior entró, no se anula dos veces.",
    largoMaximo: 130,
    usos: [USO_DE_TEXTOS_DEL_ENVIO],
    fuente: { decision: "DEC-VEN-168" },
  },
  "ventas.envio.venta_a_cuenta_verificando": {
    porDefecto: "Verificando la venta a cuenta. Todavía no se sabe si entró.",
    largoMaximo: 130,
    usos: [USO_DE_TEXTOS_DEL_ENVIO],
    fuente: { decision: "DEC-VEN-168" },
  },
  "ventas.envio.venta_a_cuenta_no_figura": {
    porDefecto:
      "Todavía no figura la venta a cuenta. Volvé a tocar “Confirmar venta a cuenta”: si la anterior entró, no se carga dos veces.",
    largoMaximo: 130,
    usos: [USO_DE_TEXTOS_DEL_ENVIO],
    fuente: { decision: "DEC-VEN-168" },
  },
  "ventas.envio.cargo_a_habitacion_verificando": {
    porDefecto: "Verificando el cargo a la habitación. Todavía no se sabe si entró.",
    largoMaximo: 130,
    usos: [USO_DE_TEXTOS_DEL_ENVIO],
    fuente: { decision: "DEC-VEN-168" },
  },
  "ventas.envio.cargo_a_habitacion_no_figura": {
    porDefecto:
      "Todavía no figura el cargo a la habitación. Volvé a tocar “Cargar a la habitación”: si el anterior entró, no se carga dos veces.",
    largoMaximo: 130,
    usos: [USO_DE_TEXTOS_DEL_ENVIO],
    fuente: { decision: "DEC-VEN-168" },
  },
  "ventas.envio.no_entregues_la_plata": {
    porDefecto: "No entregues la plata hasta que figure.",
    largoMaximo: 130,
    usos: [USO_DE_TEXTOS_DEL_ENVIO],
    fuente: { decision: "DEC-VEN-168" },
  },
} as const;
