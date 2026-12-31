import type { DeclaracionDeCaso } from "../../../capacidades/permisos/declaracion";

/**
 * Las consultas de ventas (ADR-005; E4 §3.12, §3.13 y §3.15) y la acción que cada una exige al guard (cruce X1). Mirar es de los tres roles
 * (`ventas.ver`). `ticketParaFacturar` es además el puerto que ofrece ventas al facturador (E1).
 */
export const DECLARACIONES_DE_CONSULTAS = {
  cotizarVentaRapida: { accion: "ventas.ver" },
  estadoDeCajasParaCobrar: { accion: "ventas.ver" },
  opcionesParaCobrar: { accion: "ventas.ver" },
  documentoDelTicket: { accion: "ventas.ver" },
  fichaDeCuenta: { accion: "ventas.ver" },
  fichaDeTicket: { accion: "ventas.ver" },
  ventaDeLaCuenta: { accion: "ventas.ver" },
  ticketsDelDia: { accion: "ventas.ver" },
  fichaDelTicketDelDia: { accion: "ventas.ver" },
  listarTickets: { accion: "ventas.ver" },
  ticketsPendientesDeFacturar: { accion: "ventas.ver" },
  ticketParaFacturar: { accion: "ventas.ver" },
  resumenDeVentasDeLaJornada: { accion: "ventas.ver" },
  ticketsDeLaJornada: { accion: "ventas.ver" },
  ticketsPorCobranza: { accion: "ventas.ver" },
  anulacionesDeLaJornada: { accion: "ventas.ver" },
  correccionesDeLaJornada: { accion: "ventas.ver" },
  cortesiasDeLaJornada: { accion: "ventas.ver" },
  informeDeAnulaciones: { accion: "informe_de_anulaciones.ver" },
  informeDeCortesias: { accion: "informe_de_cortesias.ver" },
} as const satisfies Record<string, DeclaracionDeCaso>;

/** El aviso de lo que no se descontó al cobrar (`consultas/stock-no-descontado.ts`, pieza aparte): lo ve quien cierra la cuenta, sin permiso de stock (DEC-STK-034). */
export const DECLARACIONES_DE_STOCK_NO_DESCONTADO = {
  stockNoDescontadoDeUnaVenta: { accion: "cuentas.cerrar" },
} as const satisfies Record<string, DeclaracionDeCaso>;

/** Los platos compartidos de tickets anulados (`consultas/platos-compartidos-anulados.ts`): se miran desde Stock, con su permiso. */
export const DECLARACIONES_DE_PLATOS_COMPARTIDOS_ANULADOS = {
  platosCompartidosAnulados: { accion: "stock.ver" },
  ticketsDeLosEjemplares: { accion: "stock.ver" },
} as const satisfies Record<string, DeclaracionDeCaso>;
