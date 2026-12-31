import { registroDeExcepcion } from "../../../capacidades/controles/decision";
import { exigirSucursal, type ErrorDeAlcance } from "../../../capacidades/permisos/alcance";
import type { ReglasDeEmpresa } from "../../../capacidades/permisos/empresa";
import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";
import type { ContextoOperativo } from "../../../contexto/contexto";
import type { EleccionDeTickets } from "../../../primitivas/cuentas/eleccion-de-tickets";
import {
  importeATexto,
  importeDesdeTexto,
  restar,
  sumar,
  type Importe,
} from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import {
  esUuidCanonico,
  sucursalId as aSucursalId,
} from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { sumarDiasCiviles, type FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import {
  anularAsientoEnTx,
  registrarAsientoEnTx,
  type ErrorDelLibro,
  type TxDeSaldos,
} from "../../saldos_de_partes/publico";
import {
  claveDeLaAnulacionDelCargoDeComprobanteCargado,
  claveDelCargoDeComprobanteCargado,
  DETALLE_DE_LA_ANULACION_DEL_CARGO_DE_COMPROBANTE_CARGADO,
  ORIGEN_DEL_CARGO_DE_COMPROBANTE_CARGADO,
} from "../dominio/cargo-de-comprobante-cargado";
import { CLASE_DEL_CARGO_DE_FACTURA } from "../dominio/cargo-de-factura";
import { excesoDelLimite } from "../dominio/cargo-de-venta";
import { CONTROL_DEL_LIMITE } from "./cargar-venta";
import type {
  EleccionSobreTickets,
  RepositorioDeComprobantesACuenta,
  TicketSinFacturar,
} from "../persistencia/repositorio-de-comprobantes-a-cuenta";
import type { TxDeCuentaCorriente } from "./contrato";

export type TxDeComprobanteACuenta = Pick<
  TxDeCuentaCorriente,
  "cuentasDeClientes" | "autorizacion" | "auditoria"
> &
  TxDeSaldos &
  Readonly<{ comprobantesACuenta: RepositorioDeComprobantesACuenta }>;

export type EntradaDeCargarComprobanteACuenta = Readonly<{
  comprobanteId: string;
  clienteId: string;
  total: Importe;
  sucursalId: string;
  fechaDelComprobante: FechaCivil;
  vencimientoDePago: FechaCivil | null;
  /** Lo que la persona eligió sobre los tickets sin facturar del cliente; `null` si no eligió. */
  tickets: EleccionDeTickets | null;
}>;

export type ErrorAlCargarComprobanteACuenta =
  | "CLIENTE_SIN_CUENTA_HABILITADA"
  | "CUENTA_SUSPENDIDA"
  | "ACTOR_REQUERIDO"
  | "DATOS_INVALIDOS"
  | "VENCIMIENTO_INVALIDO"
  | "FALTA_ELEGIR_TICKETS"
  | "TICKET_NO_DISPONIBLE"
  | "FACTURA_MENOR_QUE_TICKETS"
  | MotivoDeRechazo
  | ErrorDeAlcance
  | ErrorDelLibro;

/**
 * El cargo de una factura cargada a mano «a cuenta», DENTRO de la transacción de quien carga, completa o corrige el comprobante (quien ya tiene tomado el comprobante: el orden de bloqueo es comprobante →
 * cliente). Guard `cuenta_corriente.cargar_a_cuenta`. La ficha del cliente se toma `FOR UPDATE`; sin ficha habilitada no se escribe NADA y la carga entera se deshace. El límite de crédito no frena una
 * factura ya hecha (DEC-CCL-021): queda en la auditoría. Repetir no duplica (marca única y clave derivada del comprobante).
 */
export async function cargarComprobanteACuentaEnTx(
  tx: TxDeComprobanteACuenta,
  contexto: ContextoOperativo,
  reglas: ReglasDeEmpresa,
  entrada: EntradaDeCargarComprobanteACuenta,
): Promise<Resultado<null, ErrorAlCargarComprobanteACuenta>> {
  const permiso = await exigirAccion(reglas, "cuenta_corriente.cargar_a_cuenta", () =>
    tx.autorizacion.delActor(contexto),
  );
  if (!permiso.ok) return permiso;
  const persona = contexto.personaId;
  if (persona === null) return err("ACTOR_REQUERIDO");
  if (
    !esUuidCanonico(entrada.comprobanteId) ||
    !esUuidCanonico(entrada.clienteId) ||
    !esUuidCanonico(entrada.sucursalId) ||
    entrada.total.unidades <= 0n ||
    entrada.total.moneda !== ARS
  ) {
    return err("DATOS_INVALIDOS");
  }
  // Quien carga tiene que poder operar en la sucursal del comprobante (se lee en la misma transacción), como en 0209.
  const alcance = exigirSucursal(
    await tx.autorizacion.sucursalesDelActor(contexto),
    aSucursalId(entrada.sucursalId),
  );
  if (!alcance.ok) return alcance;
  const { empresaId, ahora } = contexto;
  const ficha = await tx.cuentasDeClientes.obtenerPorParteParaActualizar(
    empresaId,
    entrada.clienteId,
  );
  if (ficha === null) return err("CLIENTE_SIN_CUENTA_HABILITADA");
  if (ficha.estado !== "HABILITADA") return err("CUENTA_SUSPENDIDA");
  if ((await tx.comprobantesACuenta.marcaDe(empresaId, entrada.comprobanteId)) !== null) {
    return ok(null);
  }
  const pendientes = await tx.comprobantesACuenta.ticketsSinFacturar(
    empresaId,
    entrada.clienteId,
    entrada.sucursalId,
  );
  const eleccion = resolverEleccion(pendientes, entrada);
  if (!eleccion.ok) return eleccion;
  const { incluidos, deuda, cual } = eleccion.valor;
  const saldo = await tx.saldos.saldoDeParte(empresaId, entrada.clienteId, "A_COBRAR");
  const exceso = excesoDelLimite(ficha.limite, saldo, deuda);
  const vence =
    entrada.vencimientoDePago !== null
      ? ok(entrada.vencimientoDePago)
      : sumarDiasCiviles(entrada.fechaDelComprobante, ficha.plazoDias);
  if (!vence.ok) return err("VENCIMIENTO_INVALIDO");
  let asientoId: string | null = null;
  if (deuda.unidades > 0n) {
    const asiento = await registrarAsientoEnTx(tx, contexto, {
      parteId: entrada.clienteId,
      sentido: "A_COBRAR",
      clase: CLASE_DEL_CARGO_DE_FACTURA,
      importe: deuda,
      origen: {
        tipo: ORIGEN_DEL_CARGO_DE_COMPROBANTE_CARGADO,
        id: entrada.comprobanteId,
        orden: 1,
      },
      venceEl: vence.valor,
      clave: claveDelCargoDeComprobanteCargado(entrada.comprobanteId),
      hechoEn: ahora,
      distribucion: [{ centroDeCosto: entrada.sucursalId, importe: deuda }],
    });
    if (!asiento.ok) return asiento;
    asientoId = asiento.valor.asientoId;
  }
  await tx.comprobantesACuenta.insertar({
    empresa: empresaId,
    comprobanteId: entrada.comprobanteId,
    importe: deuda,
    asientoId,
    eleccion: cual,
    ticketsPendientes: pendientes.length,
    cargadoPor: persona,
    cargadoEn: ahora,
  });
  await tx.comprobantesACuenta.incluirTickets(
    empresaId,
    entrada.comprobanteId,
    incluidos,
    persona,
    ahora,
  );
  await tx.auditoria.registrar({
    empresaId,
    actorPersonaId: persona,
    accion: "cuenta_corriente.comprobante_cargado_a_cuenta",
    entidad: "comprobante_cargado_a_cuenta",
    entidadId: entrada.comprobanteId,
    despues: {
      comprobanteId: entrada.comprobanteId,
      parteId: entrada.clienteId,
      asientoId,
      total: importeATexto(entrada.total),
      deuda: importeATexto(deuda),
      eleccionSobreTickets: cual,
      ticketsSinFacturar: pendientes.length,
      ticketsIncluidos: incluidos.map((t) => t.ticketId),
      venceEl: vence.valor,
      ...(exceso === null
        ? {}
        : {
            excedeElLimite: true,
            exceso: importeATexto(exceso),
            limite: importeATexto(ficha.limite),
            saldoPrevio: importeATexto(saldo),
          }),
    },
  });
  if (exceso !== null) {
    // Este camino nunca frenó por el límite (el comprobante ya se emitió afuera): deja la excepción para «Para revisar» (A-112 p.26).
    const registro = registroDeExcepcion(
      { control: CONTROL_DEL_LIMITE, nivel: "PERMITIR", confirmado: false },
      { entidad: "comprobante_cargado_a_cuenta", entidadId: entrada.comprobanteId },
    );
    await tx.auditoria.registrar({
      empresaId,
      actorPersonaId: persona,
      accion: registro.accion,
      entidad: registro.entidad,
      entidadId: registro.entidadId,
      despues: {
        ...registro.despues,
        sucursalId: entrada.sucursalId,
        exceso: importeATexto(exceso),
        limite: importeATexto(ficha.limite),
      },
    });
  }
  return ok(null);
}

/**
 * Qué se incluye y cuánta deuda nueva queda: el total de la factura menos la deuda que ya generaron los tickets incluidos. Con tickets sin facturar hay que elegir; incluir uno que no está
 * disponible, o una factura por menos que los tickets, no guarda nada.
 */
function resolverEleccion(
  pendientes: readonly TicketSinFacturar[],
  entrada: EntradaDeCargarComprobanteACuenta,
): Resultado<
  Readonly<{ incluidos: readonly TicketSinFacturar[]; deuda: Importe; cual: EleccionSobreTickets }>,
  "FALTA_ELEGIR_TICKETS" | "TICKET_NO_DISPONIBLE" | "FACTURA_MENOR_QUE_TICKETS"
> {
  const pedido = entrada.tickets;
  if (pedido?.eleccion !== "INCLUYE") {
    if (pendientes.length === 0) {
      return ok({ incluidos: [], deuda: entrada.total, cual: "SIN_TICKETS" });
    }
    return pedido === null
      ? err("FALTA_ELEGIR_TICKETS")
      : ok({ incluidos: [], deuda: entrada.total, cual: "DEUDA_NUEVA" });
  }
  const elegidos = new Set(pedido.ticketIds);
  const incluidos = pendientes.filter((t) => elegidos.has(t.ticketId));
  if (elegidos.size === 0 || incluidos.length !== elegidos.size) return err("TICKET_NO_DISPONIBLE");
  const suma = incluidos.reduce(
    (total, t) => sumar(total, t.importe),
    importeDesdeTexto(ARS, "0.00"),
  );
  if (suma.unidades > entrada.total.unidades) return err("FACTURA_MENOR_QUE_TICKETS");
  return ok({ incluidos, deuda: restar(entrada.total, suma), cual: "INCLUYE_TICKETS" });
}

export type ErrorAlRevertirElCargo = "CARGO_CON_COBRANZAS" | "ACTOR_REQUERIDO" | ErrorDelLibro;

/**
 * El espejo del cargo al anular o corregir el comprobante, en la MISMA transacción. Sin cargo, no hace nada. Con algo ya imputado (cobranza o compensación) NO se anula (`CARGO_CON_COBRANZAS`): primero se
 * deshace esa imputación; el libro la desharía solo y la plata quedaría sin destino. La transacción es serializable: una cobranza que llega a la vez hace fallar a una de las dos.
 */
export async function revertirCargoDeComprobanteEnTx(
  tx: TxDeComprobanteACuenta,
  contexto: ContextoOperativo,
  comprobanteId: string,
): Promise<Resultado<null, ErrorAlRevertirElCargo>> {
  const marca = await tx.comprobantesACuenta.marcaDe(contexto.empresaId, comprobanteId);
  if (marca === null) return ok(null);
  const persona = contexto.personaId;
  if (persona === null) return err("ACTOR_REQUERIDO");
  const soltar = () =>
    tx.comprobantesACuenta.soltarTickets(
      contexto.empresaId,
      comprobanteId,
      persona,
      contexto.ahora,
    );
  const { asientoId } = marca;
  if (asientoId === null) {
    await soltar();
    return ok(null);
  }
  // La fila se toma ANTES de mirar lo imputado: anular deshace imputaciones, así que un cobro no puede entrar en el medio.
  const estado = await tx.saldos.estadoDeAsiento(contexto.empresaId, asientoId, "bloquear");
  if (estado === null) return err("ASIENTO_NO_ENCONTRADO");
  if (estado.anulado) {
    await soltar();
    return ok(null);
  }
  if (estado.imputado.unidades > 0n) return err("CARGO_CON_COBRANZAS");
  const espejo = await anularAsientoEnTx(tx, contexto, {
    asientoId,
    detalle: DETALLE_DE_LA_ANULACION_DEL_CARGO_DE_COMPROBANTE_CARGADO,
    clave: claveDeLaAnulacionDelCargoDeComprobanteCargado(comprobanteId),
  });
  if (!espejo.ok) return espejo;
  await soltar();
  return ok(null);
}
