import type { DeclaracionDeCaso } from "../../../capacidades/permisos/declaracion";

/**
 * Las consultas de Reservas (PR-1) y la acción que cada una exige al guard (cruce X1): mirar los tipos, las habitaciones, los bloqueos y las estadías es de los tres roles, dentro de las sucursales de su
 * alcance (SUPUESTO DEC-RES-014). Solo leen.
 */
export const DECLARACIONES_DE_CONSULTAS_DE_RESERVAS = {
  listarTiposDeHabitacion: { accion: "tipos_de_habitacion.ver" },
  listarTiposDeEmpresa: { accion: "tipos_de_habitacion.ver" },
  listarHabitaciones: { accion: "habitaciones.ver" },
  listarBloqueos: { accion: "bloqueos.ver" },
  listarEstadias: { accion: "estadias.ver" },
  listarParaResolver: { accion: "estadias.ver" },
  verEstadia: { accion: "estadias.ver" },
  verReserva: { accion: "estadias.ver" },
  reservaDeUnaFactura: { accion: "estadias.ver" },
  precioDeLaEstadia: { accion: "estadias.ver" },
  opcionesDePrecio: { accion: "estadias.ver" },
  repartoDelPrecioAMano: { accion: "estadias.ajustar_precio" },
  /** El reporte de noches sin cargo por persona y día: lo ve quien puede darlas (SUPUESTO DEC-RES-065). */
  cortesiasPorUsuarioYDia: { accion: "estadias.dar_cortesia" },
  /** Las reservas a las que les falta precio: las ve quien puede pactar (DEC-RES-094). */
  estadiasSinPrecio: { accion: "estadias.pactar_precio" },
  cuentaDeLaEstadia: { accion: "folios.ver" },
  /** El aviso de saldo sin cobrar al registrar la salida: lo ve quien puede registrarla (el importe, además, pide ver cuentas). */
  avisoDeSalida: { accion: "estadias.registrar_salida" },
  /** «¿Entró el cobro de este intento?»: lo pregunta quien puede cobrar. */
  cobroDeLaClave: { accion: "reservas.registrar_cobro" },
  fichasParecidasParaCobrar: { accion: "reservas.registrar_cobro" },
  /** La lista para elegir a qué habitación cargar un consumo del bar: la ve quien puede cargarlo. */
  habitacionesParaCargar: { accion: "estadias.cargar_consumo" },
  /** La política de cancelación vigente de la sucursal: la ve quien puede cargarla. */
  verPoliticaDeCancelacion: { accion: "estadias.configurar_cancelacion" },
  listarArmados: { accion: "armados.ver" },
  listarCamas: { accion: "camas.ver" },
  profesionalesLibres: { accion: "turnos.crear" },
  /** Turnos: la agenda, los servicios y la próxima hora las ve quien puede dar turnos; los profesionales y los pendientes, quien los configura. */
  agendaDelDia: { accion: "turnos.crear" },
  serviciosDeLaSucursal: { accion: "turnos.crear" },
  profesionalesDeLaSucursal: { accion: "turnos.configurar" },
  turnosPendientes: { accion: "turnos.configurar" },
  proximaHoraLibre: { accion: "turnos.crear" },
  /** Elegir qué usuario es un profesional: solo id y nombre (SUPUESTO del orquestador, DEC-RES-225). */
  usuariosParaProfesional: { accion: "turnos.configurar" },
  armadosDeLasHabitaciones: { accion: "habitaciones.ver" },
  disponibilidad: { accion: "habitaciones.ver" },
  /** El aviso por capacidad y la recomendación de tipo: lo mismo que ya ve quien mira la disponibilidad. */
  tiposParaElGrupo: { accion: "habitaciones.ver" },
  /** El aviso de «Cargar reserva» (DEC-RES-045): el permiso de la pantalla, el mismo que «Guardar» (DEC-RES-039). */
  huespedYaSeAlojo: { accion: "estadias.crear" },
} as const satisfies Record<string, DeclaracionDeCaso>;
