import type { Kysely } from "kysely";
import type { EmpresaId, SucursalId } from "../../../primitivas/identificadores/marca";
import type { VentasDb } from "./esquema";
import {
  crearRepositorioDeDocumentos,
  type RepositorioDeDocumentos,
} from "./repositorio-de-documentos";
import { crearRepositorioDeCuentas, type RepositorioDeCuentas } from "./repositorio-de-cuentas";
import {
  crearRepositorioDeLineasDeConjunto,
  type RepositorioDeLineasDeConjunto,
} from "./repositorio-de-lineas-de-conjunto";
import { crearRepositorioDeLecturas, type LecturasDeVentas } from "./repositorio-de-lecturas";
import {
  crearLecturaDeTicketsParaCuentas,
  type LecturaDeTicketsParaCuentas,
} from "./lectura-de-tickets-para-cuentas";
import {
  crearLecturaDePendientesDelCliente,
  type LecturaDePendientesDelCliente,
} from "./lectura-de-pendientes-del-cliente";
import {
  crearRepositorioDeServicios,
  type RepositorioDeServicios,
} from "./repositorio-de-servicios";
import { crearRepositorioDeTickets, type RepositorioDeTickets } from "./repositorio-de-tickets";

/** Los repositorios de ventas, armados sobre la MISMA conexión de la transacción (la composición los suma a la `Tx` compuesta). */
export type RepositoriosDeVentas = Readonly<{
  cuentas: RepositorioDeCuentas;
  /** 0181 (E8): los sellos de la línea de un combo. */
  lineasDeConjunto: RepositorioDeLineasDeConjunto;
  /** 0119: el servicio de la sucursal (abrir y cerrar el servicio). */
  servicios: RepositorioDeServicios;
  /** SAL-SRV (D6): lo único que caja mira del servicio (`TxDeCaja.hayServicioAbierto`): si queda uno que SE PUEDA cerrar. Con mesas abiertas no se puede (0119) y la caja se cierra igual (DEC-CAJ-157). */
  hayServicioAbierto: (empresa: EmpresaId, sucursal: SucursalId) => Promise<boolean>;
  tickets: RepositorioDeTickets;
  /** VFCP-10: toma el ticket de una cobranza `FOR UPDATE` (`TxDeCaja.bloquearTicketDeLaCobranza`), para que dos devoluciones del mismo ticket se turnen. */
  bloquearTicketDeLaCobranza: (empresa: EmpresaId, cobranza: string) => Promise<boolean>;
  /** VFCP-9: lo único que caja mira del ticket (`TxDeCaja.ticketAnuladoDeLaCobranza`): si el de una cobranza está anulado. */
  ticketAnuladoDeLaCobranza: (empresa: EmpresaId, cobranza: string) => Promise<boolean | null>;
  /** C2: los comprobantes del ticket de una cobranza que cuentan para devolver (`documentosQueCuentan`) (`TxDeCaja.facturacionDeLaCobranza` los pregunta a fiscal por la composición). Solo lectura. */
  comprobantesDeLaCobranza: (empresa: EmpresaId, cobranza: string) => Promise<readonly string[]>;
  /** C1: el ticket de una cobranza (para sumar lo aplicado a la cuenta del cliente por sus notas de crédito). Solo lectura. */
  ticketDeLaCobranza: (empresa: EmpresaId, cobranza: string) => Promise<string | null>;
  documentos: RepositorioDeDocumentos;
  lecturasDeVentas: LecturasDeVentas;
  /** CC-5: el número, la sucursal y el canal de un ticket para mostrarlo como origen de un movimiento de la cuenta corriente. */
  ticketsParaCuentas: LecturaDeTicketsParaCuentas;
  /** DEC-CLI-001: lo que de un cliente impide anonimizarlo (tickets emitidos, dónde cayó en caja lo que se le vendió). */
  pendientesDelCliente: LecturaDePendientesDelCliente;
}>;

/** La pregunta de caja sobre el servicio, en un solo lugar (también la usa el arnés de las pruebas): ¿queda uno abierto que se pueda cerrar? */
export const hayServicioPorCerrar =
  (servicios: ReturnType<typeof crearRepositorioDeServicios>) =>
  async (empresa: EmpresaId, sucursal: SucursalId): Promise<boolean> =>
    (await servicios.abiertoDeLaSucursal(empresa, sucursal, "VER")) !== null &&
    (await servicios.cuentasConAnclaAbiertas(empresa, sucursal)).length === 0;

export function crearRepositoriosDeVentas(db: {
  withTables<T extends object>(): Kysely<T & VentasDb>;
}): RepositoriosDeVentas {
  const conexion = db.withTables<VentasDb>();
  const servicios = crearRepositorioDeServicios(conexion);
  const tickets = crearRepositorioDeTickets(conexion);
  return {
    cuentas: crearRepositorioDeCuentas(conexion),
    lineasDeConjunto: crearRepositorioDeLineasDeConjunto(conexion),
    servicios,
    hayServicioAbierto: hayServicioPorCerrar(servicios),
    tickets,
    bloquearTicketDeLaCobranza: (empresa, cobranza) =>
      tickets.bloquearTicketDeLaCobranza(empresa, cobranza),
    ticketAnuladoDeLaCobranza: (empresa, cobranza) =>
      tickets.ticketAnuladoDeLaCobranza(empresa, cobranza),
    comprobantesDeLaCobranza: (empresa, cobranza) =>
      tickets.comprobantesDeLaCobranza(empresa, cobranza),
    ticketDeLaCobranza: (empresa, cobranza) => tickets.ticketDeLaCobranza(empresa, cobranza),
    documentos: crearRepositorioDeDocumentos(conexion),
    lecturasDeVentas: crearRepositorioDeLecturas(conexion),
    ticketsParaCuentas: crearLecturaDeTicketsParaCuentas(conexion),
    pendientesDelCliente: crearLecturaDePendientesDelCliente(conexion),
  };
}
