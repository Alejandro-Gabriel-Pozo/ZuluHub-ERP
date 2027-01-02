import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import {
  comprobanteIdDeLaFactura,
  documentoIdDeLaFactura,
  origenDeLaFactura,
} from "../dominio/factura-de-ticket";
import { ticketId, type TicketId } from "../dominio/identificadores";
import { periodoDeLaFactura } from "../dominio/periodo-de-servicio";
import { renglonesDeLaFactura, servicioDelTicket } from "../dominio/renglones-de-la-factura";
import { consultarComprobanteDelTicket } from "./comprobante-vigente-del-ticket";
import { exigirAlcance, exigirUuid, prepararComando, traducir } from "./comun";
import { exigirSinDevolucionParaRefacturar } from "./devolucion-que-impide-refacturar";
import type { DependenciasDeVentas, TxDeVentas } from "./contrato";
import type { ErrorDeVentas } from "./errores";
import { facturabilidadAhora } from "./facturar-antes-de-cobrar";
import { exigirPermisoDeFacturarSinCobrar } from "./permiso-de-facturar-sin-cobrar";
import type { ReceptorDeFactura } from "./puertos-de-facturacion";

type R<S> = Resultado<S, ErrorDeVentas>;

export type EntradaDeEmitirComprobanteDeTicket = Readonly<{
  ticketId: string;
  /** El receptor tal como lo manda la pantalla: ventas lo pasa a fiscal, que lo valida. */
  receptor: ReceptorDeFactura;
  /** La condición de venta tal como la tildó la pantalla (DEC-FIS-045): ventas la pasa a fiscal, que la valida. */
  condicionDeVenta: readonly string[];
  puntoDeVentaId: string;
  /** La clave de la pantalla, un uuid por intento (idempotencia). */
  clave: string;
  /** Quien factura confirmó sacar al cliente que se le proponía. */
  sinElClientePropuesto?: boolean;
}>;

export type SalidaDeEmitirComprobanteDeTicket = Readonly<{
  ticketId: TicketId;
  comprobanteId: string;
  /** El estado del comprobante recién creado; `null` si es la repetición de una clave ya usada (el estado vigente lo da el comprobante). */
  estado: string | null;
  /** `true`: la misma clave ya había facturado este ticket; no se escribió nada. */
  yaExistia: boolean;
}>;

/**
 * `emitirComprobanteDeTicket` (E1 §3.3): la factura de un ticket cobrado (o emitido sin cobrar, con la perilla `facturar_antes_de_cobrar`, R-05), con los renglones congelados del ejemplar vigente; la persona solo
 * elige el receptor. Una transacción serializable, con el guard primero (`ventas.ver` y `comprobantes.emitir`; fiscal vuelve a pedir la suya):
 *  1. La clave ya usada devuelve ese comprobante sin escribir (con otro ticket, `CLAVE_REUTILIZADA`).
 *  2. El ticket es de la empresa y está en el alcance de quien pide; tiene que estar COBRADO, o EMITIDO con la perilla encendida o como venta a cuenta
 *     (`TICKET_NO_FACTURABLE`). La venta a cuenta impaga pide además `comprobantes.emitir_ventas_impagas` (`SIN_PERMISO_PARA_FACTURAR_SIN_COBRAR`).
 *     Facturar no cambia el estado del ticket ni lo cobrado: un EMITIDO facturado sigue EMITIDO y se cobra después como siempre.
 *  3. La fila del ticket se toma `FOR UPDATE`: dos personas que facturan el mismo ticket se turnan.
 *  4. Si ya tiene un documento vigente se le pregunta a FISCAL (`consultarComprobanteDelTicket`, la misma pregunta que hace `anularTicket`) si el
 *     comprobante sigue valiendo: si vale (también «Confirmando»), el ticket ya está facturado (`TICKET_YA_FACTURADO`) y no se emite otro; si dejó de valer (rechazado, descartado o acreditado por completo) se marca
 *     ese documento no vigente y sigue, en la misma transacción.
 *     Con una devolución sin anular y una factura anulada con nota, la venta (a cuenta o de mostrador) no se factura de nuevo (`TICKET_CON_DEVOLUCION`; si no puede anularla, `TICKET_CON_DEVOLUCION_SIN_PERMISO`).
 *     Si es venta a cuenta y la factura anterior dejó de valer, primero se vuelve a deber lo que sus notas habían bajado (`reabrirDeudaEnTx`), y el permiso se decide con esa deuda.
 *  5. El origen del intento sale de (ticket, intento) de manera determinística (`origenDeLaFactura`); fiscal repite por origen.
 *  6. Los renglones son los del ejemplar vigente; fiscal valida que su total sea el del ejemplar vigente y emite (nada va a ARCA dentro de la transacción).
 *  7. Se guarda el puntero `documento_de_ticket` y se audita. Todo o nada: si algo falla después de fiscal, no queda ni la factura.
 * «Facturado» lo decide siempre fiscal: el puntero no es una marca propia. Sin `facturador` (la composición no lo armó), se rechaza.
 */
async function emitir(
  tx: TxDeVentas,
  dependencias: DependenciasDeVentas,
  contexto: ContextoOperativo,
  entrada: EntradaDeEmitirComprobanteDeTicket,
): Promise<R<SalidaDeEmitirComprobanteDeTicket>> {
  const { empresaId } = contexto;
  const persona = await prepararComando(tx, contexto, dependencias.reglas, [
    "ventas.ver",
    "comprobantes.emitir",
  ]);
  if (!persona.ok) return persona;
  const facturador = dependencias.facturador;
  if (facturador === undefined) return err("FACTURACION_NO_DISPONIBLE");
  const ids = exigirUuid(entrada.ticketId, entrada.puntoDeVentaId, entrada.clave);
  if (!ids.ok) return ids;

  const previa = await tx.documentos.porClave(empresaId, entrada.clave);
  if (previa !== null) {
    if (previa.ticketId !== entrada.ticketId) return err("CLAVE_REUTILIZADA");
    return ok({
      ticketId: previa.ticketId,
      comprobanteId: previa.comprobanteId,
      estado: null,
      yaExistia: true,
    });
  }

  const ticket = await tx.tickets.obtener(empresaId, ticketId(entrada.ticketId));
  if (ticket === null) return err("TICKET_NO_ENCONTRADO");
  const alcance = await exigirAlcance(tx, contexto, ticket.sucursalId);
  if (!alcance.ok) return alcance;
  if (!(await tx.documentos.bloquearTicket(empresaId, ticket.id)))
    return err("TICKET_NO_ENCONTRADO");
  // Con la fila tomada se vuelve a leer: lo que sigue es lo que vale mientras dure la transacción.
  const actual = await tx.tickets.obtener(empresaId, ticket.id);
  // COBRADO siempre; EMITIDO con la perilla encendida (leída con la fila tomada: apagarla en medio de la emisión se ve acá), o venta a cuenta saldada con plata o compensación, o impaga (con su permiso). ANULADO y CORTESIA, nunca.
  // Cargado a una habitación (DEC-RES-101): no se factura por separado. El cargo de la cuenta se toma después del ticket (el orden de siempre).
  if (actual === null) return err("TICKET_NO_FACTURABLE");
  // Venta a cuenta que ya tuvo factura: la ficha se toma antes que el cargo (el orden de cobrar a cuenta).
  const deCuenta =
    actual.cargadoAParteId !== null &&
    (await tx.documentos.delTicket(empresaId, actual.id)).length > 0;
  if (deCuenta) {
    if (dependencias.cuentaCorriente === undefined) return err("CUENTA_CORRIENTE_NO_DISPONIBLE");
    await dependencias.cuentaCorriente.tomarCuentaEnTx(tx, contexto, actual.cargadoAParteId);
  }
  let facturable = await facturabilidadAhora(tx, contexto, actual, "bloquear");
  if (facturable === "NO") return err("TICKET_NO_FACTURABLE");

  const comprobante = await consultarComprobanteDelTicket(tx, dependencias, contexto, ticket.id);
  if (!comprobante.ok) return comprobante;
  const { documentos, vigente, caido } = comprobante.valor;
  if (vigente !== null) {
    return err({ error: "TICKET_YA_FACTURADO", comprobanteId: vigente.comprobanteId });
  }
  const sinDevolucion = await exigirSinDevolucionParaRefacturar(
    tx,
    facturador,
    contexto,
    dependencias.reglas,
    actual,
  );
  if (!sinDevolucion.ok) return sinDevolucion;
  // La factura anterior dejó de valer: lo que sus notas bajaron de la cuenta se vuelve a deber, y con esa deuda se decide el permiso. Cualquier rechazo de acá en adelante revierte todo.
  if (deCuenta && caido !== null) {
    const reabierta = await dependencias.cuentaCorriente?.reabrirDeudaEnTx(tx, contexto, {
      ticketId: actual.id,
    });
    if (reabierta === undefined) return err("CUENTA_CORRIENTE_NO_DISPONIBLE");
    if (!reabierta.ok) return err(reabierta.error);
    facturable = await facturabilidadAhora(tx, contexto, actual, "bloquear");
    if (facturable === "NO") return err("TICKET_NO_FACTURABLE");
  }
  // Después de «ya facturado»: a quien no puede, se le pide que la haga otro solo si todavía falta hacerla.
  if (facturable === "CON_PERMISO_PROPIO") {
    const puede = await exigirPermisoDeFacturarSinCobrar(tx, contexto, dependencias.reglas);
    if (!puede.ok) return puede;
  }
  if (
    caido !== null &&
    !(await tx.documentos.marcarNoVigente(empresaId, caido.id, contexto.ahora))
  ) {
    return err("INVARIANTE_DE_VENTAS");
  }

  const intento = documentos.reduce((mayor, d) => Math.max(mayor, d.intento), 0) + 1;
  const datos = await tx.lecturasDeVentas.ticketParaFacturar(empresaId, ticket.id);
  if (datos === null) return err("TICKET_NO_ENCONTRADO");
  // El período de la factura sale de los renglones congelados del ejemplar vigente. Un ticket mixto (con y sin período, o de encuadres distintos) NO se emite: falla
  // antes de llamar a fiscal y revierte todo, y jamás cae a «productos» por las dudas.
  const periodo = periodoDeLaFactura(datos.renglones);
  if (!periodo.ok) return periodo;
  // Hasta el PR-2 fiscal no emite servicios con período: un ticket con período no se factura (nunca como «productos»). El PR-2 saca esta línea.
  if (periodo.valor !== null) return err("PERIODO_NO_SOPORTADO");
  const origen = origenDeLaFactura(ticket.id, intento, datos.ejemplarVigenteId);
  const comprobanteId = comprobanteIdDeLaFactura(ticket.id, intento);
  const salida = await facturador.emitirEnTx(tx, contexto, {
    origen,
    comprobanteId,
    puntoDeVentaId: entrada.puntoDeVentaId,
    sucursalId: ticket.sucursalId,
    receptor: entrada.receptor,
    condicionDeVenta: entrada.condicionDeVenta,
    // Una estadía sale con una línea por cada precio (cantidad = noches); lo demás, renglón por renglón (Q-PF-4, `renglones-de-la-factura.ts`).
    renglones: renglonesDeLaFactura(datos.renglones, facturador.largoMaximoDeLaDescripcion),
    totalEsperado: datos.total,
    periodoDeServicio: periodo.valor,
    servicioDelTicket: servicioDelTicket(datos.renglones, datos.ticket.fechaNegocio),
    clienteParteId: actual.cargadoAParteId,
    sinElClientePropuesto: entrada.sinElClientePropuesto === true,
  });
  if (!salida.ok) return err({ error: "FACTURACION_FALLIDA", causa: salida.error });

  const documentoId = documentoIdDeLaFactura(ticket.id, intento);
  await tx.documentos.insertar(empresaId, {
    id: documentoId,
    ticketId: ticket.id,
    ejemplarId: datos.ejemplarVigenteId,
    intento,
    clave: entrada.clave,
    comprobanteId: salida.valor.comprobanteId,
    creadoPor: persona.valor,
    creadoEn: contexto.ahora,
  });
  await tx.auditoria.registrar({
    empresaId,
    actorPersonaId: persona.valor,
    accion: "DOCUMENTO_DE_TICKET_CREADO",
    entidad: "documento_de_ticket",
    entidadId: documentoId,
    despues: {
      ticketId: ticket.id,
      ejemplarId: datos.ejemplarVigenteId,
      intento,
      comprobanteId: salida.valor.comprobanteId,
      origen: origen.tipo,
      ...(salida.valor.sinElClienteDe === undefined
        ? {}
        : { sinElClientePropuesto: salida.valor.sinElClienteDe }),
    },
  });
  return ok({
    ticketId: ticket.id,
    comprobanteId: salida.valor.comprobanteId,
    estado: salida.valor.estado,
    yaExistia: salida.valor.yaExistia,
  });
}

export function armarEmitirComprobanteDeTicket(dependencias: DependenciasDeVentas) {
  return async function emitirComprobanteDeTicket(
    contexto: ContextoOperativo,
    entrada: EntradaDeEmitirComprobanteDeTicket,
  ): Promise<R<SalidaDeEmitirComprobanteDeTicket>> {
    const resultado = await dependencias.transacciones.ejecutar({ contexto }, (tx) =>
      emitir(tx, dependencias, contexto, entrada),
    );
    return traducir(resultado);
  };
}
