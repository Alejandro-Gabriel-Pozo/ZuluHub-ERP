import type { SucursalId } from "../../../primitivas/identificadores/marca";
import type { EstadoDeTicket } from "../dominio/estados";
import type { PeriodoDeServicio } from "../dominio/periodo-de-servicio";
import type { Ejemplar, Ticket } from "./repositorio-de-tickets";

/** Las filas planas que devuelven las lecturas de ventas (E4 §3.12, §3.13 y §3.15): importes y cantidades como TEXTO decimal exacto. */
export type TicketDeJornada = Readonly<{
  ticketId: string;
  /** La cuenta de la que salió el ticket (para saber si era de una mesa). */
  cuentaId: string;
  numero: number;
  estado: EstadoDeTicket;
  ejemplarVigente: number;
  ejemplarVigenteId: string;
  totalOriginal: string;
  /** El total del ejemplar vigente; 0 si el ticket está anulado. */
  totalVigente: string;
  totalCobrado: string;
  /** `totalCobrado − totalVigente`: distinto de 0 solo si el ticket se anuló o se corrigió a la baja después de cobrarlo. */
  diferencia: string;
  cobranzaId: string | null;
  cobros: readonly Readonly<{ cobroId: string; origenOrden: number; importe: string }>[];
  emitidoPor: string;
  emitidoEn: Date;
  /** El cliente al que se le cargó la venta (0107); `null` si no hay. */
  cargadoAParteId: string | null;
  /** La estadía a cuya habitación se cargó (0254). */
  cargadoAEstadiaId: string | null;
}>;

export type TicketPorCobranza = Readonly<{
  cobranzaId: string;
  ticketId: string;
  numero: number;
  estado: EstadoDeTicket;
  ejemplarVigente: number;
  ejemplarVigenteId: string;
  totalVigente: string;
  totalCobrado: string;
}>;

export type AnulacionDeLaJornada = Readonly<{
  tipo: "CUENTA" | "LINEA";
  cuentaId: string;
  lineaId: string | null;
  producto: string | null;
  importe: string;
  motivo: string;
  quien: string;
  cuando: Date;
}>;

export type CorreccionDeLaJornada = Readonly<{
  ticketId: string;
  numero: number;
  ejemplarVigente: number;
  tipo: "ANULACION" | "CORRECCION";
  motivo: string;
  diferencia: string;
  quien: string;
  cuando: Date;
}>;

export type CortesiaDeLaJornada = Readonly<{
  ticketId: string;
  numero: number;
  ejemplarVigente: number;
  tipo: "TOTAL" | "PARCIAL";
  lineas: readonly string[];
  quien: string;
  cuando: Date;
}>;

export type CuentaAbierta = Readonly<{
  cuentaId: string;
  etiqueta: string | null;
  totalProvisorio: string;
  abiertaEn: Date;
}>;

export type ResumenDeVentas = Readonly<{
  emitidos: Readonly<{ cantidad: number; total: string }>;
  cobrados: Readonly<{ cantidad: number; total: string }>;
  cortesias: Readonly<{ cantidad: number; total: string }>;
  anulados: Readonly<{ cantidad: number; total: string }>;
  ticketsConLineaACero: number;
  cuentasAnuladas: number;
  lineasAnuladas: number;
  correcciones: number;
  totalCobradoPorTickets: string;
}>;

export type TicketPendienteDeFacturar = Readonly<{
  ticketId: string;
  numero: number;
  sucursalId: string;
  estado: EstadoDeTicket;
  fechaNegocio: string;
  ejemplarVigente: number;
  total: string;
  /** Cuándo se cobró en caja; `null` si el ticket sigue EMITIDO (con la perilla `facturar_antes_de_cobrar`, o saldado desde la cuenta). */
  cobradoEn: Date | null;
}>;

export type CursorDePendientes = Readonly<{
  fechaNegocio: string;
  numero: number;
  sucursalId: string;
}>;

export type FiltroDePendientes = Readonly<{
  /** `null`: todas las sucursales (solo cuando el alcance de quien pide es TODAS). */
  sucursales: readonly SucursalId[] | null;
  fechaDesde: string | null;
  fechaHasta: string | null;
  /** `true`: además de los COBRADO entran los EMITIDO (la empresa enciende `facturar_antes_de_cobrar`); `false`: de los EMITIDO, solo los cargados a una cuenta (la consulta deja los saldados). Nunca CORTESIA ni ANULADO. */
  conEmitidos: boolean;
  /** Solo `SIN_COMPROBANTE` existe hasta que E1 cree los documentos fiscales; con `COMPROBANTE_ANULADO` no hay nada. */
  despuesDe: CursorDePendientes | null;
  limite: number;
}>;

export type RenglonParaFacturar = Readonly<{
  /** El producto del renglón es un servicio (0426; el tipo no se puede cambiar): define el concepto de la factura. */
  esServicio: boolean;
  lineaCuentaId: string;
  descripcion: string;
  varianteNombre: string | null;
  opciones: readonly Readonly<{ grupo: string; nombre: string; recargo: string }>[];
  cantidad: string;
  unidadDeVenta: string;
  /** El símbolo de la unidad de venta (`unidad_de_medida.simbolo`, E2): lo que imprime el facturador. */
  unidadSimbolo: string;
  precioUnitario: string;
  alicuota: string;
  importe: string;
  /** El código del producto en el catálogo (`producto.codigo`, 0203); `null` si no tiene. Se congela en el renglón del comprobante. */
  codigo: string | null;
  /** El período de servicio del renglón (0165); `null` en un renglón de siempre. De él sale el período de la factura (`periodoDeLaFactura`). */
  periodo: PeriodoDeServicio | null;
  /** Qué se alquila (0165); `null` en un renglón de siempre. Va junto con `periodo`. */
  encuadre: string | null;
}>;

export type TicketParaFacturar = Readonly<{
  ticket: Ticket;
  ejemplarVigenteId: string;
  total: string;
  renglones: readonly RenglonParaFacturar[];
}>;

export type FichaDeTicketLeida = Readonly<{
  ticket: Ticket;
  /** Del más reciente al más antiguo; el primero es el vigente. */
  ejemplares: readonly Ejemplar[];
  renglonesDelVigente: readonly RenglonParaFacturar[];
  /** Los renglones del ejemplar ORIGINAL (el 1): lo que se vendió, aunque el ticket se haya anulado después. Igual a los del vigente si hay un solo ejemplar. */
  renglonesDelOriginal: readonly RenglonParaFacturar[];
  /** La anulación vigente del ticket (`ticket_correccion` de tipo ANULACION), o `null` si no está anulado. */
  anulacion: Readonly<{ motivo: string; hechaPor: string; hechaEn: Date }> | null;
  cobranza: Readonly<{
    id: string;
    cajaId: string;
    creadaEn: Date;
    aplicaciones: readonly Readonly<{
      orden: number;
      cobroId: string;
      cuentaDeCobroId: string | null;
      importe: string;
    }>[];
  }> | null;
}>;
