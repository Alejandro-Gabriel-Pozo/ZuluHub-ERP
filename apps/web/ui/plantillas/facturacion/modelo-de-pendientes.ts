import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import {
  direccionDeEmitirDesdeUnTicket,
  direccionDeFacturarLaPenalidad,
  direccionDeFacturarLaSena,
  direccionDePendientes,
} from "./filtros-del-listado";
import { formatearFecha, formatearImporte } from "../../patrones/formato-fiscal";
import { rutaDeFacturarLaEstadia, rutaDeLaCuenta } from "../reservas/rutas-de-reservas";

/**
 * El modelo de vista de «Pendientes de facturar» (E1 §3.6; acta A-103): las ventas sin comprobante vigente y, después, las estadías con algo sin facturar y las señas sin factura, de la sucursal con
 * la que trabaja la persona. Es una lista blanca: de cada fila solo sale qué es, de cuándo, cuánto y el motivo (columna «Motivo», DEC-FIS-087). La venta lleva a Emitir desde su ticket; la estadía, a
 * facturarla o a su cuenta si todavía hay noches sin pasar; la seña, a facturarla. Ningún importe se calcula acá. Chequeo: `test/web/pendientes-modelo.test.ts`.
 */

/** Lo que la lista necesita de `PendientesDeFacturarParaLaPantalla`: un subconjunto estructural (la UI no importa la composición). */
export type PendientesParaMostrar = Readonly<{
  tickets: readonly Readonly<{
    ticketId: string;
    numero: number;
    fechaNegocio: string;
    total: Readonly<{ moneda: string; monto: string }>;
  }>[];
  siguiente: Readonly<{ fechaNegocio: string; numero: number; sucursalId: string }> | null;
  estadias?: readonly Readonly<{
    estadiaId: string;
    reservaId: string | null;
    titular: string;
    habitacion: string;
    entrada: string;
    salida: string;
    porFacturar: string | null;
    sinPasar: readonly Readonly<{ noche: string; productos: readonly string[] }>[];
    senas: readonly Readonly<{ cobroId: string; fecha: string; importe: string }>[];
    /** Lo retenido de una seña que todavía no se facturó. */
    retenciones: readonly Readonly<{
      resolucionId: string;
      cobroId: string;
      fecha: string;
      importe: string;
    }>[];
  }>[];
  siguienteDeEstadias?: Readonly<{ entrada: string; estadiaId: string }> | null;
  estadiasSinPermiso?: true;
}>;

type FilaDePendiente = Readonly<{
  id: string;
  href: string;
  /** «Venta N.º 124», o el titular de la estadía. */
  titulo: string;
  /** El día de la venta; en una estadía, la habitación y las fechas; en una seña, la habitación y la fecha del cobro. */
  detalle: readonly string[];
  /** «$ 12.000,00»; `null` si todavía no hay nada en la cuenta. */
  total: string | null;
  motivo: string;
}>;

export type PendientesArmados = Readonly<{
  filas: readonly FilaDePendiente[];
  /** El rótulo de la columna del motivo. */
  rotuloDelMotivo: string;
  /** El aviso de la lista vacía, o `null` si hay algo que mostrar. */
  vacio: string | null;
  siguiente: Readonly<{ href: string; texto: string }> | null;
}>;

/** La dirección de la página que sigue: los tres datos del cursor viajan como parámetros y el servidor los valida de nuevo. */
export function direccionDeLaPaginaDePendientes(
  cursor: NonNullable<PendientesParaMostrar["siguiente"]>,
): string {
  const parametros = new URLSearchParams({
    despuesFecha: cursor.fechaNegocio,
    despuesNumero: String(cursor.numero),
    despuesSucursal: cursor.sucursalId,
  });
  return `${direccionDePendientes()}?${parametros.toString()}`;
}

function direccionDeLaPaginaDeEstadias(
  cursor: NonNullable<PendientesParaMostrar["siguienteDeEstadias"]>,
): string {
  const parametros = new URLSearchParams({
    despuesEntrada: cursor.entrada,
    despuesEstadia: cursor.estadiaId,
  });
  return `${direccionDePendientes()}?${parametros.toString()}`;
}

/** «25/12 (Alojamiento) y 26/12 (Alojamiento, Desayuno)»: el formato del texto aprobado (DEC-FIS-069). */
function nochesEnPalabras(
  noches: readonly Readonly<{ noche: string; productos: readonly string[] }>[],
): string {
  const partes = noches.map(
    (n) => `${formatearFecha(n.noche).slice(0, 5)} (${n.productos.join(", ")})`,
  );
  const ultima = partes.pop() ?? "";
  return partes.length === 0 ? ultima : `${partes.join(", ")} y ${ultima}`;
}

function filasDeLaEstadia(
  d: DiccionarioResuelto,
  e: NonNullable<PendientesParaMostrar["estadias"]>[number],
): FilaDePendiente[] {
  const reservaId = e.reservaId ?? "";
  const habitacion = texto(d, "reservas.cargar_reserva.habitacion_n", { n: e.habitacion });
  const filas: FilaDePendiente[] = [];
  if (e.porFacturar !== null || e.sinPasar.length > 0) {
    const falta = e.sinPasar.length > 0;
    filas.push({
      id: e.estadiaId,
      href: falta
        ? rutaDeLaCuenta(e.estadiaId, reservaId)
        : rutaDeFacturarLaEstadia(e.estadiaId, reservaId),
      titulo: e.titular,
      detalle: [habitacion, `${formatearFecha(e.entrada)} – ${formatearFecha(e.salida)}`],
      total: e.porFacturar === null ? null : formatearImporte(e.porFacturar),
      motivo: falta
        ? texto(d, "fiscal.pantalla.pendientes_falta_pasar", {
            noches: nochesEnPalabras(e.sinPasar),
          })
        : texto(d, "fiscal.pantalla.pendientes_lista_para_facturar"),
    });
  }
  for (const s of e.senas) {
    filas.push({
      id: s.cobroId,
      href: direccionDeFacturarLaSena(e.estadiaId, s.cobroId),
      titulo: e.titular,
      detalle: [habitacion, formatearFecha(s.fecha)],
      total: formatearImporte(s.importe),
      motivo: texto(d, "fiscal.pantalla.pendientes_sena_sin_facturar"),
    });
  }
  for (const r of e.retenciones) {
    filas.push({
      id: r.resolucionId,
      href: direccionDeFacturarLaPenalidad(e.estadiaId, r.cobroId, r.resolucionId),
      titulo: e.titular,
      detalle: [habitacion, formatearFecha(r.fecha)],
      total: formatearImporte(r.importe),
      motivo: texto(d, "fiscal.pantalla.pendientes_penalidad_sin_facturar"),
    });
  }
  return filas;
}

export function armarLosPendientes(
  d: DiccionarioResuelto,
  pagina: PendientesParaMostrar,
): PendientesArmados {
  const filas: readonly FilaDePendiente[] = [
    ...pagina.tickets.map((t) => ({
      id: t.ticketId,
      href: direccionDeEmitirDesdeUnTicket(t.ticketId),
      titulo: texto(d, "fiscal.pantalla.emitir_venta_numero", { numero: String(t.numero) }),
      detalle: [formatearFecha(t.fechaNegocio)],
      total: formatearImporte(t.total.monto),
      motivo: texto(d, "fiscal.pantalla.pendientes_lista_para_facturar"),
    })),
    ...(pagina.estadias ?? []).flatMap((e) => filasDeLaEstadia(d, e)),
  ];
  const siguiente =
    pagina.siguiente !== null
      ? direccionDeLaPaginaDePendientes(pagina.siguiente)
      : pagina.siguienteDeEstadias == null
        ? null
        : direccionDeLaPaginaDeEstadias(pagina.siguienteDeEstadias);
  return {
    filas,
    rotuloDelMotivo: texto(d, "fiscal.pantalla.pendientes_rotulo_motivo"),
    vacio:
      filas.length === 0 && siguiente === null && pagina.estadiasSinPermiso !== true
        ? texto(d, "fiscal.pantalla.pendientes_vacio")
        : null,
    siguiente:
      siguiente === null
        ? null
        : { href: siguiente, texto: texto(d, "fiscal.pantalla.listado_pagina_siguiente") },
  };
}

/** La entrada de la consulta desde la dirección: solo la página que sigue (lo demás lo pone el servidor). Lo inválido se ignora y vuelve a la primera. */
export function pedidoDeLosPendientes(
  params: Readonly<Record<string, string | readonly string[] | undefined>>,
): unknown {
  const uno = (nombre: string): string | undefined => {
    const valor = params[nombre];
    return Array.isArray(valor) ? (valor[0] as string | undefined) : (valor as string | undefined);
  };
  const entrada = uno("despuesEntrada");
  const estadiaId = uno("despuesEstadia");
  if (entrada !== undefined && estadiaId !== undefined) {
    return { despuesDeEstadia: { entrada, estadiaId } };
  }
  const fechaNegocio = uno("despuesFecha");
  const numero = uno("despuesNumero");
  const sucursalId = uno("despuesSucursal");
  return fechaNegocio === undefined || numero === undefined || sucursalId === undefined
    ? {}
    : { despuesDe: { fechaNegocio, numero, sucursalId } };
}
