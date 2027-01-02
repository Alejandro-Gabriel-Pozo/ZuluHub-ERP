/**
 * Reservas (hotel; brief PR-RES-1 «tipos de habitación y habitaciones» y PR-RES-hotel-DISENO §3.1 del repositorio de documentos). Este primer tramo trae solo la configuración: los tipos de
 * habitación (nombre, encuadre fiscal y capacidad con vigencia) y las habitaciones (nombre, horas de entrada y salida, alta y baja, y su tipo con vigencia). Los bloqueos (una habitación fuera de venta por noches, con motivo; se levantan desde hoy) son de la migración 0172. Las tarifas, las reservas, el folio
 * y los informes son tramos siguientes. Nació `en_desarrollo` y se abrió como `disponible` (DEC-RES-167): «disponible» NO lo enciende; sigue rechazando con `MODULO_NO_ACTIVO` hasta que el plan del cliente lo traiga y se active.
 * `requiere`: `administracion` (las sucursales). Efectos: mirar es `LECTURA`; dar de alta, editar, mover y reactivar crean o amplían; desactivar un tipo y dar de baja una habitación cierran; bloquear y levantar un bloqueo amplían (levantar vuelve a ofrecer la habitación).
 * Quién tiene cada permiso: `permisos-de-reservas.ts`.
 */
export const MODULO_DE_RESERVAS = {
  estado: "disponible",
  obligatorio: false,
  requiere: ["administracion"],
  usaSiExiste: [],
  datosRequeridos: [],
  implementadoPor: ["modulos/reservas", "modulos/tarifas"],
  acciones: {
    "tipos_de_habitacion.ver": { capacidad: null, efecto: "LECTURA" },
    "tipos_de_habitacion.crear": { capacidad: null, efecto: "CREA_AMPLIA" },
    "tipos_de_habitacion.editar": { capacidad: null, efecto: "CREA_AMPLIA" },
    "tipos_de_habitacion.desactivar": { capacidad: null, efecto: "COMPLETA_CIERRA" },
    "tipos_de_habitacion.reactivar": { capacidad: null, efecto: "CREA_AMPLIA" },
    "tipos_de_empresa.editar": { capacidad: null, efecto: "CREA_AMPLIA" },
    "habitaciones.ver": { capacidad: null, efecto: "LECTURA" },
    "habitaciones.crear": { capacidad: null, efecto: "CREA_AMPLIA" },
    "habitaciones.editar": { capacidad: null, efecto: "CREA_AMPLIA" },
    "habitaciones.dar_de_baja": { capacidad: null, efecto: "COMPLETA_CIERRA" },
    "habitaciones.reactivar": { capacidad: null, efecto: "CREA_AMPLIA" },
    "bloqueos.ver": { capacidad: null, efecto: "LECTURA" },
    "bloqueos.crear": { capacidad: null, efecto: "CREA_AMPLIA" },
    "bloqueos.levantar": { capacidad: null, efecto: "CREA_AMPLIA" },
    "estadias.ver": { capacidad: null, efecto: "LECTURA" },
    "estadias.crear": { capacidad: null, efecto: "CREA_AMPLIA" },
    "estadias.editar": { capacidad: null, efecto: "CREA_AMPLIA" },
    "estadias.reprogramar": { capacidad: null, efecto: "CREA_AMPLIA" },
    "estadias.registrar_entrada": { capacidad: null, efecto: "CREA_AMPLIA" },
    "estadias.cancelar": { capacidad: null, efecto: "COMPLETA_CIERRA" },
    "estadias.registrar_salida": { capacidad: null, efecto: "COMPLETA_CIERRA" },
    "estadias.marcar_no_show": { capacidad: null, efecto: "COMPLETA_CIERRA" },
    "estadias.marcar_no_show_anticipado": { capacidad: null, efecto: "COMPLETA_CIERRA" },
    "estadias.deshacer": { capacidad: null, efecto: "COMPLETA_CIERRA" },
    "estadias.cambiar_destino_de_sena": { capacidad: null, efecto: "COMPLETA_CIERRA" },
    "estadias.configurar_cancelacion": { capacidad: null, efecto: "CREA_AMPLIA" },
    "armados.ver": { capacidad: null, efecto: "LECTURA" },
    "camas.ver": { capacidad: null, efecto: "LECTURA" },
    "armados.crear": { capacidad: null, efecto: "CREA_AMPLIA" },
    "armados.editar": { capacidad: null, efecto: "CREA_AMPLIA" },
    "armados.desactivar": { capacidad: null, efecto: "COMPLETA_CIERRA" },
    "armados.reactivar": { capacidad: null, efecto: "CREA_AMPLIA" },
    "camas.crear": { capacidad: null, efecto: "CREA_AMPLIA" },
    "camas.editar": { capacidad: null, efecto: "CREA_AMPLIA" },
    "camas.desactivar": { capacidad: null, efecto: "COMPLETA_CIERRA" },
    "camas.reactivar": { capacidad: null, efecto: "CREA_AMPLIA" },
    // Tarifas (T2, módulo de código `tarifas`, D-32): mirar y cotizar es lectura; crear, editar (períodos, valores, reglas y feriados) y reactivar amplían; pausar cierra.
    "tarifas.ver": { capacidad: null, efecto: "LECTURA" },
    "tarifas.crear": { capacidad: null, efecto: "CREA_AMPLIA" },
    "tarifas.editar": { capacidad: null, efecto: "CREA_AMPLIA" },
    "tarifas.pausar": { capacidad: null, efecto: "COMPLETA_CIERRA" },
    "tarifas.reactivar": { capacidad: null, efecto: "CREA_AMPLIA" },
    // Precio pactado por noche (T3): pactar y ajustar (incluido quitar un renglón) amplían o cambian lo acordado.
    "estadias.pactar_precio": { capacidad: null, efecto: "CREA_AMPLIA" },
    "estadias.ajustar_precio": { capacidad: null, efecto: "CREA_AMPLIA" },
    "estadias.dar_cortesia": { capacidad: null, efecto: "CREA_AMPLIA" },
    // Cuenta de la estadía (T4): mirar es lectura; abrir crea; pasar las noches completa lo ya pactado.
    "folios.ver": { capacidad: null, efecto: "LECTURA" },
    "folios.abrir": { capacidad: null, efecto: "CREA_AMPLIA" },
    "estadias.liquidar": { capacidad: null, efecto: "COMPLETA_CIERRA" },
    "estadias.cargar_consumo": { capacidad: null, efecto: "CREA_AMPLIA" },
    // Escribir otro importe para un producto con precio al cargarlo a la habitación (DEC-VEN-196).
    "estadias.cambiar_importe_al_cargar": { capacidad: null, efecto: "CREA_AMPLIA" },
    "consumos.anular": { capacidad: null, efecto: "COMPLETA_CIERRA" },
    "estadias.habilitar_consumos": { capacidad: null, efecto: "CREA_AMPLIA" },
    "reservas.registrar_cobro": { capacidad: null, efecto: "CREA_AMPLIA" },
    "reservas.configurar_cobro_de_senas": { capacidad: null, efecto: "CREA_AMPLIA" },
  },
} as const;
