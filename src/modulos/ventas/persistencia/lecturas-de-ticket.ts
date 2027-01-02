import { sql, type Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import type { EstadoDeTicket } from "../dominio/estados";
import { esUuid } from "../dominio/identificadores";
import type { VentasDb } from "./esquema";
import type { Ejemplar, Ticket } from "./repositorio-de-tickets";
import type {
  FichaDeTicketLeida,
  RenglonParaFacturar,
  TicketParaFacturar,
} from "./tipos-de-lecturas";

/** Lo que hace falta para nombrar un ticket en un selector: su número, su canal, su fecha y su sucursal (para respetar el alcance). */
export type ResumenDeTicket = Readonly<{
  id: string;
  numero: number;
  canal: "SALON" | "MOSTRADOR";
  fechaNegocio: string;
  sucursalId: string;
}>;

type Fila = Record<string, unknown>;
const texto = (v: unknown): string => String(v);
const numero = (v: unknown): number => Number(v);
const fecha = (v: unknown): Date => v as Date;

/** La venta de una cuenta tal como quedó: su ticket, el ejemplar vigente y los cobros que guardó la cobranza. */
export type VentaDeUnaCuentaLeida = Readonly<{
  ticketId: string;
  numero: number;
  estado: EstadoDeTicket;
  sucursalId: string;
  cargadoAParteId: string | null;
  cargadoAEstadiaId: string | null;
  ejemplarId: string;
  total: string;
  cobros: readonly Readonly<{
    medioDePagoId: string;
    cuentaDeCobroId: string | null;
    importe: Readonly<{ moneda: string; monto: string }>;
  }>[];
}>;

/** Las lecturas de UN ticket (E4 §3.12 y §3.13): la ficha con su historial de ejemplares y el ticket listo para facturar. Solo lectura. */
export interface LecturasDeTicket {
  ticketParaFacturar(empresa: EmpresaId, ticket: string): Promise<TicketParaFacturar | null>;
  fichaDeTicket(empresa: EmpresaId, ticket: string): Promise<FichaDeTicketLeida | null>;
  /** La venta de esa cuenta de la empresa, o `null` si no tiene ticket. */
  ventaDeLaCuenta(empresa: EmpresaId, cuenta: string): Promise<VentaDeUnaCuentaLeida | null>;
  /** El resumen de esos tickets de la empresa (uno que no es de la empresa no figura), en una sola lectura. */
  resumenDeTickets(empresa: EmpresaId, tickets: readonly string[]): Promise<ResumenDeTicket[]>;
}

export function crearLecturasDeTicket(db: Kysely<VentasDb>): LecturasDeTicket {
  async function renglonesDe(empresa: EmpresaId, ejemplar: string): Promise<RenglonParaFacturar[]> {
    const filas = await sql<Fila>`
      select l.id as linea_cuenta_id, l.descripcion, l.variante_nombre, el.cantidad::text as cantidad, l.unidad_de_venta, um.simbolo as unidad_simbolo, coalesce(p.tipo = 'SERVICIO', false) as es_servicio,
             l.precio_unitario::text as precio_unitario, l.alicuota, el.importe::text as importe, p.codigo as codigo,
             l.periodo_desde::text as periodo_desde, l.periodo_hasta::text as periodo_hasta, l.encuadre,
             coalesce((select json_agg(json_build_object('grupo', o.nombre_de_grupo, 'nombre', o.nombre, 'recargo', o.recargo::text)
                                       order by o.orden)
                         from linea_cuenta_opcion o where o.empresa_id = l.empresa_id and o.linea_id = l.id), '[]'::json) as opciones
        from ejemplar_linea el
        join linea_cuenta l on l.id = el.linea_cuenta_id and l.empresa_id = el.empresa_id
        join unidad_de_medida um on um.id = l.unidad_de_venta
        left join producto p on p.id = l.producto_id and p.empresa_id = l.empresa_id
       where el.empresa_id = ${empresa} and el.ejemplar_id = ${ejemplar}
       order by l.posicion`.execute(db);
    return filas.rows.map((f) => ({
      lineaCuentaId: texto(f["linea_cuenta_id"]),
      descripcion: texto(f["descripcion"]),
      varianteNombre: f["variante_nombre"] === null ? null : texto(f["variante_nombre"]),
      opciones: f["opciones"] as RenglonParaFacturar["opciones"],
      esServicio: f["es_servicio"] === true,
      cantidad: texto(f["cantidad"]),
      unidadDeVenta: texto(f["unidad_de_venta"]),
      unidadSimbolo: texto(f["unidad_simbolo"]),
      precioUnitario: texto(f["precio_unitario"]),
      alicuota: texto(f["alicuota"]),
      importe: texto(f["importe"]),
      codigo: f["codigo"] === null ? null : texto(f["codigo"]),
      periodo:
        f["periodo_desde"] === null || f["periodo_hasta"] === null
          ? null
          : {
              desde: texto(f["periodo_desde"]) as FechaCivil,
              hasta: texto(f["periodo_hasta"]) as FechaCivil,
            },
      encuadre: f["encuadre"] === null ? null : texto(f["encuadre"]),
    }));
  }

  return {
    async resumenDeTickets(empresa, tickets) {
      const validos = tickets.filter(esUuid);
      if (validos.length === 0) return [];
      const filas = await sql<Fila>`
        select t.id, t.numero, t.sucursal_id, t.fecha_negocio::text as fecha_negocio, (c.ancla_tipo is null) as mostrador
          from ticket t join cuenta_consumo c on c.empresa_id = t.empresa_id and c.id = t.cuenta_id
         where t.empresa_id = ${empresa} and t.id = any(${validos}::uuid[])`.execute(db);
      return filas.rows.map((f) => ({
        id: texto(f["id"]),
        numero: numero(f["numero"]),
        canal: f["mostrador"] === true ? "MOSTRADOR" : "SALON",
        fechaNegocio: texto(f["fecha_negocio"]),
        sucursalId: texto(f["sucursal_id"]),
      }));
    },

    async ventaDeLaCuenta(empresa, cuenta) {
      if (!esUuid(cuenta)) return null;
      const filas = await sql<Fila>`
        select t.id, t.numero, t.estado, t.sucursal_id, t.cargado_a_parte_id, t.cargado_a_renglon_de_reserva_id,
               ev.id as ejemplar_id, ev.total::text as total, k.resultado -> 'cobros' as cobros
          from ticket t
          join ticket_ejemplar ev on ev.empresa_id = t.empresa_id and ev.ticket_id = t.id and ev.numero_de_ejemplar = t.ejemplar_vigente
          left join cobranza_de_ticket k on k.empresa_id = t.empresa_id and k.ticket_id = t.id
         where t.empresa_id = ${empresa} and t.cuenta_id = ${cuenta}`.execute(db);
      const f = filas.rows[0];
      if (f === undefined) return null;
      return {
        ticketId: texto(f["id"]),
        numero: numero(f["numero"]),
        estado: f["estado"] as EstadoDeTicket,
        sucursalId: texto(f["sucursal_id"]),
        cargadoAParteId: f["cargado_a_parte_id"] === null ? null : texto(f["cargado_a_parte_id"]),
        cargadoAEstadiaId:
          f["cargado_a_renglon_de_reserva_id"] === null
            ? null
            : texto(f["cargado_a_renglon_de_reserva_id"]),
        ejemplarId: texto(f["ejemplar_id"]),
        total: texto(f["total"]),
        cobros: (f["cobros"] ?? []) as VentaDeUnaCuentaLeida["cobros"],
      };
    },

    async ticketParaFacturar(empresa, ticketId) {
      if (!esUuid(ticketId)) return null;
      const t = await sql<Fila>`
        select t.id, t.sucursal_id, t.cuenta_id, t.numero, t.fecha_negocio::text as fecha_negocio, t.estado, t.total::text as total,
               t.sesion_de_caja_id, t.ejemplar_vigente, t.emitido_por, t.emitido_en, t.cargado_a_parte_id, t.cargado_a_renglon_de_reserva_id, t.version, ev.id as ejemplar_vigente_id,
               ev.total::text as total_vigente
          from ticket t
          join ticket_ejemplar ev on ev.empresa_id = t.empresa_id and ev.ticket_id = t.id and ev.numero_de_ejemplar = t.ejemplar_vigente
         where t.empresa_id = ${empresa} and t.id = ${ticketId}`.execute(db);
      const f = t.rows[0];
      if (f === undefined) return null;
      return {
        ticket: aTicketDeFila(f),
        ejemplarVigenteId: texto(f["ejemplar_vigente_id"]),
        total: texto(f["total_vigente"]),
        renglones: await renglonesDe(empresa, texto(f["ejemplar_vigente_id"])),
      };
    },

    async fichaDeTicket(empresa, ticketId) {
      if (!esUuid(ticketId)) return null;
      const t = await sql<Fila>`
        select t.id, t.sucursal_id, t.cuenta_id, t.numero, t.fecha_negocio::text as fecha_negocio, t.estado, t.total::text as total,
               t.sesion_de_caja_id, t.ejemplar_vigente, t.emitido_por, t.emitido_en, t.cargado_a_parte_id, t.cargado_a_renglon_de_reserva_id, t.version
          from ticket t where t.empresa_id = ${empresa} and t.id = ${ticketId}`.execute(db);
      const f = t.rows[0];
      if (f === undefined) return null;
      const ejemplares = await sql<Fila>`
        select e.id, e.ticket_id, e.numero_de_ejemplar, e.tipo, e.total::text as total, e.ejemplar_base_id, e.creado_por, e.creado_en
          from ticket_ejemplar e where e.empresa_id = ${empresa} and e.ticket_id = ${ticketId}
         order by e.numero_de_ejemplar desc`.execute(db);
      const vigente = ejemplares.rows.find(
        (e) => numero(e["numero_de_ejemplar"]) === numero(f["ejemplar_vigente"]),
      );
      const original = ejemplares.rows.find((e) => numero(e["numero_de_ejemplar"]) === 1);
      const anulaciones = await sql<Fila>`
        select k.motivo, k.hecha_por, k.hecha_en from ticket_correccion k
         where k.empresa_id = ${empresa} and k.ticket_id = ${ticketId} and k.tipo = 'ANULACION'
         order by k.hecha_en desc limit 1`.execute(db);
      const anulacion = anulaciones.rows[0];
      const cobranza = await sql<Fila>`
        select c.id, c.caja_id, c.creada_en from cobranza_de_ticket c where c.empresa_id = ${empresa} and c.ticket_id = ${ticketId}`.execute(
        db,
      );
      const c = cobranza.rows[0];
      const aplicaciones =
        c === undefined
          ? []
          : (
              await sql<Fila>`
                select a.orden, a.cobro_id, a.cuenta_de_cobro_id, a.importe::text as importe
                  from aplicacion_de_cobro a where a.empresa_id = ${empresa} and a.cobranza_id = ${texto(c["id"])}
                 order by a.orden`.execute(db)
            ).rows;
      return {
        ticket: aTicketDeFila(f),
        ejemplares: ejemplares.rows.map(aEjemplarDeFila),
        renglonesDelVigente:
          vigente === undefined ? [] : await renglonesDe(empresa, texto(vigente["id"])),
        renglonesDelOriginal:
          original === undefined ? [] : await renglonesDe(empresa, texto(original["id"])),
        anulacion:
          anulacion === undefined
            ? null
            : {
                motivo: texto(anulacion["motivo"]),
                hechaPor: texto(anulacion["hecha_por"]),
                hechaEn: fecha(anulacion["hecha_en"]),
              },
        cobranza:
          c === undefined
            ? null
            : {
                id: texto(c["id"]),
                cajaId: texto(c["caja_id"]),
                creadaEn: fecha(c["creada_en"]),
                aplicaciones: aplicaciones.map((a) => ({
                  orden: numero(a["orden"]),
                  cobroId: texto(a["cobro_id"]),
                  cuentaDeCobroId:
                    a["cuenta_de_cobro_id"] === null ? null : texto(a["cuenta_de_cobro_id"]),
                  importe: texto(a["importe"]),
                })),
              },
      };
    },
  };
}

function aTicketDeFila(f: Fila): Ticket {
  return {
    id: texto(f["id"]) as Ticket["id"],
    sucursalId: texto(f["sucursal_id"]) as Ticket["sucursalId"],
    cuentaId: texto(f["cuenta_id"]) as Ticket["cuentaId"],
    numero: numero(f["numero"]),
    fechaNegocio: texto(f["fecha_negocio"]) as Ticket["fechaNegocio"],
    estado: f["estado"] as EstadoDeTicket,
    total: texto(f["total"]),
    sesionDeCajaId: f["sesion_de_caja_id"] === null ? null : texto(f["sesion_de_caja_id"]),
    ejemplarVigente: numero(f["ejemplar_vigente"]),
    emitidoPor: texto(f["emitido_por"]) as Ticket["emitidoPor"],
    emitidoEn: fecha(f["emitido_en"]),
    cargadoAParteId: f["cargado_a_parte_id"] === null ? null : texto(f["cargado_a_parte_id"]),
    cargadoAEstadiaId:
      f["cargado_a_renglon_de_reserva_id"] === null
        ? null
        : texto(f["cargado_a_renglon_de_reserva_id"]),
    version: numero(f["version"]),
  };
}

function aEjemplarDeFila(f: Fila): Ejemplar {
  return {
    id: texto(f["id"]) as Ejemplar["id"],
    ticketId: texto(f["ticket_id"]) as Ejemplar["ticketId"],
    numeroDeEjemplar: numero(f["numero_de_ejemplar"]),
    tipo: f["tipo"] as Ejemplar["tipo"],
    total: texto(f["total"]),
    ejemplarBaseId:
      f["ejemplar_base_id"] === null ? null : (texto(f["ejemplar_base_id"]) as Ejemplar["id"]),
    creadoPor: texto(f["creado_por"]) as Ejemplar["creadoPor"],
    creadoEn: fecha(f["creado_en"]),
  };
}
