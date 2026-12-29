import { exigirAcciones } from "../../../capacidades/permisos/exigir";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { importeCero, importesIguales, type ImporteJson } from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { cajaParaVentas } from "../../caja/publico";
import { decidirAnularTicket } from "../dominio/decisiones";
import { huellaDeAnulacion } from "../dominio/huella-de-anulacion";
import { ejemplarId, ticketId, type EjemplarId, type TicketId } from "../dominio/identificadores";
import { motivoDeAnulacion } from "../dominio/motivo";
import { numeroDeCorreccion } from "../dominio/rotulo";
import { detalleDeLaDevolucionDeStock } from "../dominio/stock-de-la-venta";
import { anulacionSegunNotas, type AnulacionSegunNotas } from "./anulacion-con-notas";
import { consultarComprobanteDelTicket } from "./comprobante-vigente-del-ticket";
import {
  exigirAlcance,
  exigirClave,
  exigirUuid,
  jornadaPorReloj,
  prepararComando,
  traducir,
} from "./comun";
import type { DependenciasDeVentas, TxDeVentas } from "./contrato";
import type { ErrorDeVentas } from "./errores";
import { platosADevolver } from "./platos-compartidos";

type R<S> = Resultado<S, ErrorDeVentas>;

export type EntradaDeAnularTicket = Readonly<{
  /** `^[A-Za-z0-9_-]{16,128}$`, la genera la pantalla por intento (idempotencia). */
  claveIdempotencia: string;
  ticketId: string;
  /** El ejemplar vigente que vio quien anula. */
  ejemplarBaseId: string;
  /** El id del ejemplar de anulación; lo manda la pantalla, como todo id de ventas (idempotencia). */
  ejemplarNuevoId: string;
  motivo: string;
  /** La sucursal con la que trabaja quien anula (la fija el servidor): un ticket de OTRA, o sin ella, es como si no existiera (`TICKET_NO_ENCONTRADO`) y no se escribe nada, también en una repetición. */
  sucursalDeTrabajo: string;
  /**
   * La caja abierta de la sucursal del ticket de la que sale el dinero (VFCP-9). SOLO con un ticket COBRADO, y entonces es obligatoria si queda algo por devolver: el pedido no lleva importes ni medios (el
   * servidor calcula el resto por medio contra la base); con un ticket que no está cobrado es `DEVOLUCION_NO_CORRESPONDE`.
   */
  cajaId?: string | undefined;
  /** DEC-VEN-120: devolver por otro medio (solo de qué par a cuál; los importes los calcula el servidor). Solo con un ticket COBRADO. */
  cambiosDeMedio?: Parameters<typeof cajaParaVentas.devolverElRestoEnTx>[2]["cambios"];
}>;

/** Lo que se devolvió al anular un ticket cobrado (lo calculó el servidor): `devolucionId: null` si no quedaba nada por devolver (ya se había devuelto todo por «Devolver»). */
export type DevolucionDeLaAnulacion = Extract<
  Awaited<ReturnType<typeof cajaParaVentas.devolverElRestoEnTx>>,
  { ok: true }
>["valor"];

export type SalidaDeAnularTicket = Readonly<{
  ticketId: TicketId;
  numero: number;
  estado: "ANULADO";
  ejemplarNuevoId: EjemplarId;
  numeroDeCorreccion: number;
  /** Lo devuelto en caja; `null` si el ticket no estaba cobrado. */
  devolucion: DevolucionDeLaAnulacion | null;
  yaExistia: boolean;
  /** Productos ocultos que recibieron stock con esta anulación (para avisar); ausente si ninguno o en una repetición. */
  productosOcultos?: readonly string[] | undefined;
}>;

const FORMA_DE_IMPORTE = (v: unknown): v is ImporteJson =>
  typeof v === "object" &&
  v !== null &&
  typeof (v as ImporteJson).moneda === "string" &&
  typeof (v as ImporteJson).monto === "string";

/** La devolución que quedó guardada en la corrección (la escribió esta misma función); una forma que no es la esperada se lee como «sin devolución». */
function devolucionGuardada(
  resultado: Readonly<Record<string, unknown>>,
): DevolucionDeLaAnulacion | null {
  const d = resultado["devolucion"];
  if (typeof d !== "object" || d === null) return null;
  const { devolucionId, total, lineas } = d as Record<string, unknown>;
  if ((typeof devolucionId !== "string" && devolucionId !== null) || !FORMA_DE_IMPORTE(total)) {
    return null;
  }
  if (!Array.isArray(lineas)) return null;
  return {
    devolucionId,
    total,
    lineas: lineas as DevolucionDeLaAnulacion["lineas"],
  };
}

/**
 * Qué deja hacer lo que las notas de crédito ya cancelaron en la cuenta del cliente. También corta la venta compensada: deshacer su cargo soltaría la compensación, que se anula entera o nada.
 */
async function segunLasNotas(
  tx: TxDeVentas,
  dependencias: DependenciasDeVentas,
  contexto: ContextoOperativo,
  ticket: Readonly<{ id: TicketId; estado: string; cargadoAParteId: string | null }>,
): Promise<R<AnulacionSegunNotas>> {
  if (ticket.cargadoAParteId === null) return ok("SIN_NOTAS");
  if (dependencias.cuentaCorriente === undefined) return err("CUENTA_CORRIENTE_NO_DISPONIBLE");
  const { asignadoPorNotas, cargo } = await dependencias.cuentaCorriente.notasDelTicketEnTx(
    tx,
    contexto,
    { ticketId: ticket.id },
  );
  let porCancelar = cargo;
  if (ticket.estado === "COBRADO") {
    const cobranza = await tx.tickets.cobranzaDeTicket(contexto.empresaId, ticket.id);
    if (cobranza === null) throw new Error("el ticket está cobrado pero no tiene su cobranza");
    porCancelar = await cajaParaVentas.restoPorDevolverEnTx(tx, contexto.empresaId, cobranza.id);
  }
  const segun = anulacionSegunNotas(asignadoPorNotas, porCancelar);
  if (segun === "PARCIAL") return err("ANULACION_CON_NOTA_PARCIAL");
  if (segun === "SIN_NOTAS") {
    const saldados = await tx.saldadoDeVentas.deLosTickets(contexto.empresaId, [ticket.id]);
    const saldado = saldados.get(ticket.id);
    if (saldado !== undefined && !importesIguales(saldado.compensado, importeCero(ARS))) {
      return err("ANULACION_DE_VENTA_COMPENSADA");
    }
  }
  return ok(segun);
}

/**
 * `anularTicket` (decisión 172: «anular todo» con motivo; E4 §3.8; VFCP-9). Un ticket cerrado nunca se edita ni se borra: se anula agregando un ejemplar de anulación (inmutable, total 0) y un
 * registro (`ticket_correccion`) con quién, cuándo, por qué y la jornada en que se hace. Una transacción serializable: guard (`tickets.corregir`), la empresa opera, el motivo es
 * obligatorio, el ticket es de la empresa (otra empresa es inexistente), la sucursal está en el alcance; la clave de idempotencia con la misma huella devuelve lo hecho y con otra,
 * `CLAVE_REUTILIZADA`. La jornada de HOY (por reloj) tiene que estar abierta o en auditoría (lo hace quien audita, decisión 170): cerrada es `JORNADA_CERRADA`.
 * `UPDATE ticket … WHERE ejemplar_vigente = <visto> AND estado <> 'ANULADO'` es el árbitro contra otra anulación, una corrección y un cobro: pierde con `EJEMPLAR_DESACTUALIZADO` o
 * `TICKET_ANULADO`. La fila del ticket se toma `FOR UPDATE` (se turna con facturar) y se le pregunta a fiscal (`consultarComprobanteDelTicket`, la misma pregunta que emitir): con
 * comprobante vigente, también «Confirmando», es `TICKET_CON_COMPROBANTE_VIGENTE` (se acredita con nota de crédito y después se anula).
 * Un ticket COBRADO devuelve el dinero EN LA MISMA operación (VFCP-9): exige además `devoluciones.registrar` y la caja abierta de la sucursal del ticket (`cajaId`; es lo único que
 * manda la pantalla), y caja calcula contra la base lo que queda por devolver por cada medio con que se cobró (`cajaParaVentas.devolverElRestoEnTx`: nada de importes del pedido;
 * el pedido puede cambiar el medio de una línea, `cambiosDeMedio`, DEC-VEN-120). Un ticket que no está cobrado no lleva ni acepta caja (`DEVOLUCION_NO_CORRESPONDE`) y se anula como siempre. La huella suma la caja solo si viene: las claves usadas antes
 * siguen dando la misma. Con stock cableado, devuelve en la MISMA transacción la salida de stock del ejemplar original (`revertirSalidaEnTx`: una sola vez, sin exigir el módulo
 * activo; sin salida previa no hace nada). Un plato compartido tiene su salida aparte y vuelve recién cuando ninguna otra cuenta lo tiene cobrado (`platosADevolver`); un error de caja, de stock o de lo que sigue revierte la anulación entera. Audita `TICKET_ANULADO` (con la devolución, si la hubo).
 */
async function anular(
  tx: TxDeVentas,
  dependencias: DependenciasDeVentas,
  contexto: ContextoOperativo,
  entrada: EntradaDeAnularTicket,
): Promise<R<SalidaDeAnularTicket>> {
  const { empresaId } = contexto;
  const persona = await prepararComando(tx, contexto, dependencias.reglas, ["tickets.corregir"]);
  if (!persona.ok) return persona;
  const clave = exigirClave(entrada.claveIdempotencia);
  if (!clave.ok) return clave;
  const ids = exigirUuid(entrada.ticketId, entrada.ejemplarBaseId, entrada.ejemplarNuevoId);
  if (!ids.ok) return ids;
  const motivo = motivoDeAnulacion(entrada.motivo);
  if (!motivo.ok) return motivo;

  const inicial = await tx.tickets.obtener(empresaId, ticketId(entrada.ticketId));
  if (inicial === null) return err("TICKET_NO_ENCONTRADO");
  const alcance = await exigirAlcance(tx, contexto, inicial.sucursalId);
  if (!alcance.ok) return alcance;
  if (entrada.sucursalDeTrabajo !== inicial.sucursalId) return err("TICKET_NO_ENCONTRADO");

  // Idempotencia por clave: la misma huella devuelve lo hecho (aunque la jornada se haya cerrado después); otra huella es otra cosa.
  // Un ticket COBRADO exige además `devoluciones.registrar` (VFCP-9; un operador ya no lo anula): se mira ANTES de escribir nada. El estado se vuelve a mirar con el ticket tomado
  // (puede haber pasado a cobrado entre la lectura y el bloqueo).
  const exigirDevolver = () =>
    exigirAcciones(dependencias.reglas, ["devoluciones.registrar"], () =>
      tx.autorizacion.delActor(contexto),
    );
  let puedeDevolver = false;
  if (inicial.estado === "COBRADO") {
    const permisoDeDevolver = await exigirDevolver();
    if (!permisoDeDevolver.ok) return permisoDeDevolver;
    puedeDevolver = true;
  }

  const huella = huellaDeAnulacion({
    ticketId: entrada.ticketId,
    ejemplarBaseId: entrada.ejemplarBaseId,
    ejemplarNuevoId: entrada.ejemplarNuevoId,
    motivo: motivo.valor,
    cajaId: entrada.cajaId,
    cambiosDeMedio: entrada.cambiosDeMedio,
  });
  const previa = await tx.tickets.correccionPorClave(empresaId, entrada.claveIdempotencia);
  if (previa !== null) {
    if (previa.huella !== huella) return err("CLAVE_REUTILIZADA");
    return ok({
      ticketId: inicial.id,
      numero: inicial.numero,
      estado: "ANULADO",
      ejemplarNuevoId: previa.ejemplarNuevoId,
      numeroDeCorreccion: numeroDeCorreccion(inicial.ejemplarVigente),
      devolucion: devolucionGuardada(previa.resultado),
      yaExistia: true,
    });
  }

  // La jornada de hoy: tomada con `FOR SHARE`, así `cerrarJornada` a la vez espera o esta operación recibe `JORNADA_CERRADA`.
  const fecha = await jornadaPorReloj(tx, contexto, inicial.sucursalId);
  if (!fecha.ok) return fecha;
  const jornada = await tx.jornadas.asegurarYBloquearCompartida({
    empresa: empresaId,
    sucursal: inicial.sucursalId,
    fecha: fecha.valor,
  });
  if (jornada.estado === "CERRADA") return err("JORNADA_CERRADA");

  // La fila del ticket `FOR UPDATE` (como `emitirComprobanteDeTicket`, después de la jornada para no cruzar el orden con el cierre): anular y
  // facturar el mismo ticket se turnan. Con la fila tomada se vuelve a leer: lo que sigue es lo que vale mientras dure la transacción.
  if (!(await tx.documentos.bloquearTicket(empresaId, inicial.id))) {
    return err("TICKET_NO_ENCONTRADO");
  }
  const ticket = await tx.tickets.obtener(empresaId, inicial.id);
  if (ticket === null) return err("TICKET_NO_ENCONTRADO");

  const vigente = await tx.tickets.ejemplarDeNumero(empresaId, ticket.id, ticket.ejemplarVigente);
  if (vigente === null) throw new Error("el ticket no tiene su ejemplar vigente");
  const decision = decidirAnularTicket({
    estadoDelTicket: ticket.estado,
    ejemplarVigenteId: vigente.id,
    ejemplarBaseId: entrada.ejemplarBaseId,
  });
  if (!decision.ok) return decision;

  // Un ticket con comprobante vigente (también «Confirmando») no se anula: primero se acredita con una nota de crédito. Fiscal decide, no el puntero.
  const comprobante = await consultarComprobanteDelTicket(tx, dependencias, contexto, ticket.id);
  if (!comprobante.ok) return comprobante;
  if (comprobante.valor.vigente !== null) {
    return err({
      error: "TICKET_CON_COMPROBANTE_VIGENTE",
      comprobanteId: comprobante.valor.vigente.comprobanteId,
      ...(comprobante.valor.vigente.acreditadoEnParte === true
        ? { acreditadoEnParte: true as const }
        : {}),
    });
  }

  // Venta a cuenta: lo que las notas de crédito ya cancelaron en la cuenta no se revierte ni se devuelve otra vez.
  const segunNotas = await segunLasNotas(tx, dependencias, contexto, ticket);
  if (!segunNotas.ok) return segunNotas;
  const yaCancelada = segunNotas.valor === "YA_CANCELADA";

  // Anular un ticket COBRADO devuelve el dinero en esta misma operación (VFCP-9): el servidor calcula el resto por medio contra la base (del pedido solo la caja y los cambios de medio) y, si algo
  // falla, el error devuelto revierte todo. La caja solo se pide, y solo se acepta, con un ticket cobrado.
  let devolucion: DevolucionDeLaAnulacion | null = null;
  if (ticket.estado === "COBRADO" && !yaCancelada) {
    if (!puedeDevolver) {
      const permisoDeDevolver = await exigirDevolver();
      if (!permisoDeDevolver.ok) return permisoDeDevolver;
    }
    const cobranza = await tx.tickets.cobranzaDeTicket(empresaId, ticket.id);
    if (cobranza === null) throw new Error("el ticket está cobrado pero no tiene su cobranza");
    const devuelta = await cajaParaVentas.devolverElRestoEnTx(tx, contexto, {
      claveDeIdempotencia: entrada.claveIdempotencia,
      cajaId: entrada.cajaId ?? null,
      cobranzaId: cobranza.id,
      sucursalDelTicket: ticket.sucursalId,
      motivo: motivo.valor,
      cambios: entrada.cambiosDeMedio,
    });
    if (!devuelta.ok) return devuelta;
    devolucion = devuelta.valor;
  } else if (
    ticket.estado !== "COBRADO" &&
    (entrada.cajaId !== undefined || (entrada.cambiosDeMedio?.length ?? 0) > 0)
  ) {
    return err("DEVOLUCION_NO_CORRESPONDE");
  }

  const anulado = await tx.tickets.anular(empresaId, ticket.id, ticket.ejemplarVigente);
  if (!anulado) {
    // 0 filas: otro cambió el ticket entre la lectura y la escritura. Se relee y se dice por qué (la serializable ya repite ante un conflicto).
    const actual = await tx.tickets.obtener(empresaId, ticket.id);
    return err(
      actual !== null && actual.estado === "ANULADO" ? "TICKET_ANULADO" : "EJEMPLAR_DESACTUALIZADO",
    );
  }
  const nuevo = ejemplarId(entrada.ejemplarNuevoId);
  await tx.tickets.insertarEjemplar(empresaId, {
    id: nuevo,
    ticketId: ticket.id,
    numeroDeEjemplar: ticket.ejemplarVigente + 1,
    tipo: "ANULACION",
    total: "0.00",
    ejemplarBaseId: vigente.id,
    creadoPor: persona.valor,
    creadoEn: contexto.ahora,
    renglones: [],
  });
  await tx.tickets.insertarCorreccion(empresaId, {
    id: entrada.ejemplarNuevoId,
    ticketId: ticket.id,
    ejemplarBaseId: vigente.id,
    ejemplarNuevoId: nuevo,
    tipo: "ANULACION",
    motivo: motivo.valor,
    clave: entrada.claveIdempotencia,
    huella,
    resultado: {
      ticketId: ticket.id,
      ejemplarNuevoId: nuevo,
      ...(devolucion === null ? {} : { devolucion }),
    },
    hechaPor: persona.valor,
    hechaEn: contexto.ahora,
  });
  // El inverso del cargo en la cuenta de la estadía (DEC-RES-101), en la misma transacción y solo con el huésped en la casa. Sin puerto no se anula (nace cerrado).
  if (ticket.cargadoAEstadiaId !== null) {
    if (dependencias.cuentaDeEstadia === undefined) return err("CARGO_A_HABITACION_NO_DISPONIBLE");
    const inverso = await dependencias.cuentaDeEstadia.anularEnTx(tx, contexto, persona.valor, {
      estadiaId: ticket.cargadoAEstadiaId,
      ticketId: ticket.id,
    });
    if (!inverso.ok) return inverso;
  }
  // El espejo del cargo a cuenta corriente (CC-2), en la misma transacción: si no, el cliente quedaría debiendo una venta anulada. Sin puerto no se anula (nace cerrado).
  if (ticket.cargadoAParteId !== null && !yaCancelada) {
    if (dependencias.cuentaCorriente === undefined) return err("CUENTA_CORRIENTE_NO_DISPONIBLE");
    // Cobrado a cuenta (CC-3): primero la cobranza y después el cargo (el orden de bloqueo está escrito en el puerto). El dinero de caja no se toca: el gerente registra la salida aparte.
    if (ticket.estado === "COBRADO") {
      const cobranza = await tx.tickets.cobranzaDeTicket(empresaId, ticket.id);
      if (cobranza === null) throw new Error("el ticket está cobrado pero no tiene su cobranza");
      const espejoDeLaCobranza = await dependencias.cuentaCorriente.anularCobranzaEnTx(
        tx,
        contexto,
        { cobranzaId: cobranza.id },
      );
      if (!espejoDeLaCobranza.ok) return espejoDeLaCobranza;
    }
    const espejo = await dependencias.cuentaCorriente.anularEnTx(tx, contexto, {
      ticketId: ticket.id,
    });
    if (!espejo.ok) return espejo;
  }
  const aOcultos = new Set<string>();
  if (dependencias.stock !== undefined) {
    const original = await tx.tickets.ejemplarDeNumero(empresaId, ticket.id, 1);
    if (original === null) throw new Error("el ticket no tiene su ejemplar original");
    // Lo propio del ticket y, aparte, los platos compartidos que ya no le quedan cobrados a ninguna otra cuenta.
    const platos = await platosADevolver(tx, empresaId, ticket.cuentaId);
    for (const id of [original.id, ...platos]) {
      const devuelto = await dependencias.stock.revertirSalidaEnTx(tx, contexto, {
        origen: { tipo: "EJEMPLAR_DE_TICKET", id },
        accion: "tickets.corregir",
        detalle: detalleDeLaDevolucionDeStock(ticket.numero),
      });
      if (!devuelto.ok) return err({ error: "STOCK_FALLIDO", causa: devuelto.error });
      for (const nombre of devuelto.valor.devueltoAOcultos ?? []) aOcultos.add(nombre);
    }
  }
  await tx.auditoria.registrar({
    empresaId,
    actorPersonaId: persona.valor,
    accion: "TICKET_ANULADO",
    entidad: "ticket",
    entidadId: ticket.id,
    antes: { estado: ticket.estado, ejemplarVigente: ticket.ejemplarVigente, total: ticket.total },
    despues: {
      estado: "ANULADO",
      ejemplarVigente: ticket.ejemplarVigente + 1,
      numero: ticket.numero,
      motivo: motivo.valor,
      ejemplarNuevoId: nuevo,
      // La devolución de caja (sin datos de tarjeta): el dinero que salió y por qué medios.
      ...(devolucion === null
        ? {}
        : {
            devolucionId: devolucion.devolucionId,
            importeDevuelto: devolucion.total,
            // DEC-VEN-120: de qué medio a cuál se pidió (vacío: cada resto por el medio del cobro).
            cambiosDeMedio: (entrada.cambiosDeMedio ?? []).map((c) => ({
              de: { ...c.de },
              a: { ...c.a },
            })),
            medios: devolucion.lineas.map((l) => ({
              medioDePagoId: l.medioDePagoId,
              importe: l.importe,
            })),
          }),
    },
  });
  return ok({
    ticketId: ticket.id,
    numero: ticket.numero,
    estado: "ANULADO",
    ejemplarNuevoId: nuevo,
    numeroDeCorreccion: numeroDeCorreccion(ticket.ejemplarVigente + 1),
    devolucion,
    yaExistia: false,
    ...(aOcultos.size === 0 ? {} : { productosOcultos: [...aOcultos] }),
  });
}

export function armarAnularTicket(dependencias: DependenciasDeVentas) {
  return async function anularTicket(
    contexto: ContextoOperativo,
    entrada: EntradaDeAnularTicket,
  ): Promise<R<SalidaDeAnularTicket>> {
    const resultado = await dependencias.transacciones.ejecutar({ contexto }, (tx) =>
      anular(tx, dependencias, contexto, entrada),
    );
    return traducir(resultado, dependencias.stock);
  };
}
