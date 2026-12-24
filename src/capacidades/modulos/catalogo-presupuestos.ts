/**
 * `presupuestos`: el presupuesto que se le emite a un cliente ANTES de facturar (Organismos, P1; DEC-VEN-113 y DEC-VEN-114). Solo informa: no asienta, no cobra ni reserva. Nace `en_desarrollo` y sin
 * plan (todo nace cerrado): el guard rechaza todo, ninguna empresa lo puede usar y no hay nada visible.
 */
export const MODULO_DE_PRESUPUESTOS = {
  estado: "en_desarrollo",
  obligatorio: false,
  requiere: ["clientes"],
  usaSiExiste: [],
  datosRequeridos: [],
  implementadoPor: ["modulos/presupuestos"],
  acciones: {
    "presupuestos.ver": { capacidad: null, efecto: "LECTURA" },
    "presupuestos.preparar": { capacidad: null, efecto: "CREA_AMPLIA" },
    "presupuestos.ajustar_precio": { capacidad: null, efecto: "CREA_AMPLIA" },
    "presupuestos.registrar_respuesta": { capacidad: null, efecto: "COMPLETA_CIERRA" },
    "presupuestos.anular": { capacidad: null, efecto: "COMPLETA_CIERRA" },
    "presupuestos.configurar_documento": { capacidad: null, efecto: "CREA_AMPLIA" },
    // Cambiar los datos de cobro y de firma: aparte de configurar la plantilla y solo del gerente (piso de 0241; DEC-VEN-126 y 135).
    "presupuestos.cambiar_datos_de_cobro": { capacidad: null, efecto: "CREA_AMPLIA" },
    "presupuestos.emitir": { capacidad: null, efecto: "COMPLETA_CIERRA" },
  },
} as const;
