import type { ContextoOperativo } from "../../../contexto/contexto";
import { crearDirectorioDePartes } from "../../clientes/publico";
import type { PersonaId } from "../../../primitivas/identificadores/marca";
import {
  importeAJson,
  importeDesdeTexto,
  type ImporteJson,
} from "../../../primitivas/dinero/importe";
import { FORMA_DEL_IMPORTE } from "../../../primitivas/dinero/forma-del-importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import { cantidadATexto, cantidadDesdeTexto } from "../../../primitivas/cantidad/cantidad";
import { precioUnitarioDesdeTexto } from "../../../primitivas/dinero/precio-unitario";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import { confirmacionesDesdeTexto, decidirCierre } from "../dominio/decisiones";
import { cuentaId, ejemplarId, type EjemplarId, type TicketId } from "../dominio/identificadores";
import { numeroDeCorreccion } from "../dominio/rotulo";
import {
  conPosicionesUnicas,
  lineasParaStockDe,
  renglonesParaStock,
  unidadesParaStock,
} from "../dominio/stock-de-la-venta";
import type { EstadoDeTicket } from "../dominio/estados";
import type { Linea } from "../persistencia/modelo-de-cuentas";
import type { Ticket } from "../persistencia/repositorio-de-tickets";
import { calcularLasLineas } from "./calculo";
import {
  exigirAlcance,
  exigirJornadaAbierta,
  type OpcionesDeLaVenta,
  exigirUuid,
  prepararComando,
  traducir,
} from "./comun";
import type { DependenciasDeVentas, TxDeVentas } from "./contrato";
import type { ErrorDeVentas } from "./errores";
import type { ExistenciaNegativaSinConfirmar, StockDeVentas } from "./puertos-de-stock";

type R<S> = Resultado<S, ErrorDeVentas>;

export type EntradaDeCerrarCuenta = Readonly<{
  cuentaId: string;
  /** Lo manda la pantalla: es el id del ejemplar ORIGINAL del ticket (idempotencia). */
  ejemplarId: string;
  confirmaciones?: readonly string[] | undefined;
  /**
   * El cliente al que se le carga la venta (R2 mínimo): una parte activa de la empresa con rol de cliente. Es un dato informativo del ticket: este caso de uso no crea
   * deuda, asiento ni cobro (el cargo al libro es de la cuenta corriente). Sin él, el cierre es exactamente el de siempre. Si la cuenta ya estaba cerrada, se devuelve su ticket
   * tal como quedó (con el cliente del que ganó) y este dato se ignora.
   */
  clienteId?: string | undefined;
  /**
   * El total que vio quien cierra (CC-5, B1a-2): OBLIGATORIO con `clienteId` (sin él, `ENTRADA_INVALIDA` y no se escribe nada) y sin efecto sin cliente. Si el total de la cuenta AHORA es otro (alguien agregó o
   * quitó algo mientras se elegía el cliente), no se cierra ni se carga nada (`TOTAL_CAMBIO` con el total actual): lo que se carga a la cuenta del cliente es lo que la persona vio. Un cierre que ya se había
   * hecho se devuelve igual (la idempotencia va primero), aunque este total ya sea viejo.
   */
  totalEsperado?: Readonly<{ moneda: string; monto: string }> | undefined;
  /**
   * CC-2: con `clienteId`, el motivo con el que quien cierra aprueba que la venta pase el límite de crédito del cliente. Solo cuenta si la venta lo supera Y quien cierra tiene
   * `cuenta_corriente.aprobar_exceso` (lo decide el servidor): si no, el cierre no se hace. Sin cliente se ignora.
   */
  aprobacionDelExceso?: Readonly<{ motivo: string }> | undefined;
}>;

export type SalidaDeCerrarCuenta = Readonly<{
  ticketId: TicketId;
  ejemplarId: EjemplarId;
  numero: number;
  numeroDeCorreccion: number;
  estado: EstadoDeTicket;
  fechaNegocio: FechaCivil;
  total: ImporteJson;
  yaEstabaCerrada: boolean;
  /** El cliente cargado al ticket; la clave falta si el ticket no tiene cliente. */
  clienteId?: string;
}>;

const directorio = crearDirectorioDePartes();

/** La salida de un ticket que ya existía (repetición): el original, con el rótulo y el estado de hoy. */
export async function salidaDelTicketExistente(
  tx: TxDeVentas,
  empresa: Parameters<TxDeVentas["tickets"]["ejemplarDeNumero"]>[0],
  ticket: Ticket,
): Promise<SalidaDeCerrarCuenta> {
  const original = await tx.tickets.ejemplarDeNumero(empresa, ticket.id, 1);
  if (original === null) throw new Error("el ticket cerrado no tiene su ejemplar original");
  return {
    ticketId: ticket.id,
    ejemplarId: original.id,
    numero: ticket.numero,
    numeroDeCorreccion: numeroDeCorreccion(ticket.ejemplarVigente),
    estado: ticket.estado,
    fechaNegocio: ticket.fechaNegocio,
    total: { moneda: "ARS", monto: ticket.total },
    yaEstabaCerrada: true,
    ...(ticket.cargadoAParteId === null ? {} : { clienteId: ticket.cargadoAParteId }),
  };
}

/**
 * El paso 7 del cierre (E4 §3.10, decisión 132): la salida de stock de lo vendido, en la MISMA transacción que el número y el ticket. Solo si hay
 * puerto de stock y alguna línea vigente descuenta HOY (la receta o el artículo se miran al cerrar, no al agregar la línea: B3; `controla_stock` solo deja fuera las copias
 * COMPARTIDAS): si el módulo se apagó con la cuenta abierta, stock dice que nada controla y no se llama a nada (D146). El origen es el ejemplar original (una salida por ticket, aunque se
 * repita el cierre), la fecha de negocio es la del TICKET y la acción es la de ventas. Con stock activo y sin depósito de venta en la sucursal el cierre
 * falla cerrado (`STOCK_SIN_DEPOSITO_DE_VENTA`, P-3); un error de stock (existencia, depósito, producto) se devuelve y revierte todo el cierre.
 * La excepción `FALTA_RECETA` no sale de acá: una línea que descuenta tiene artículo o receta (si perdió la receta entre medio, la venta pasa, D140).
 */
async function descontarStock(
  tx: TxDeVentas,
  contexto: ContextoOperativo,
  stock: StockDeVentas<TxDeVentas> | undefined,
  datos: Readonly<{
    sucursalId: string;
    vigentes: readonly Linea[];
    ejemplarId: EjemplarId;
    fechaDeNegocio: FechaCivil;
    /** La persona confirmó dejar existencias en negativo (`EXISTENCIA_NEGATIVA`); stock solo la hace valer con el control en `AVISAR`. */
    confirmoExistenciaNegativa: boolean;
  }>,
): Promise<R<null>> {
  if (stock === undefined) return ok(null);
  // B3 (dueño, 18/12/2026): la receta se mira al CERRAR. Una línea que no controlaba al agregarla (el plato no tenía artículo ni receta) entra igual a la consulta de stock, que
  // dice si hoy controla; así la receta cargada con la cuenta abierta descuenta con la versión vigente de este momento (queda en `composicion_id` del renglón). La excepción: las
  // copias COMPARTIDAS (dividir cuenta) se sellan en false a propósito, para que solo una hija descuente lo que se cocinó una vez; esas no se reintentan.
  const sinSello = datos.vigentes.filter((l) => !l.controlaStock);
  const compartidas =
    sinSello.length === 0
      ? new Set<string>()
      : await tx.cuentas.copiasCompartidas(
          contexto.empresaId,
          sinSello.map((l) => l.id),
        );
  const marcadas = datos.vigentes.filter((l) => l.controlaStock || !compartidas.has(l.id));
  if (marcadas.length === 0) return ok(null);
  // E8 §3.5: la línea de un combo va a stock como sus unidades selladas (nunca el combo).
  const combos = await tx.lineasDeConjunto.deLasLineas(
    contexto.empresaId,
    marcadas.map((l) => l.id),
  );
  const paraStock = conPosicionesUnicas(
    marcadas.flatMap((l) => lineasParaStockDe(l, unidadesParaStock(combos.get(l.id)))),
  );
  const hoy = await stock.controla(
    tx,
    contexto,
    [...new Set(paraStock.map((l) => l.productoId))],
    datos.sucursalId,
  );
  const aDescontar = paraStock.filter((l) => hoy.get(l.productoId)?.controla === true);
  if (aDescontar.length === 0) return ok(null);
  const deposito = await stock.depositoDeVenta(tx, contexto, datos.sucursalId);
  if (deposito === null) return err("STOCK_SIN_DEPOSITO_DE_VENTA");
  const renglones = renglonesParaStock(aDescontar);
  if (!renglones.ok) return err("INVARIANTE_DE_VENTAS");
  const salida = await stock.registrarSalidaEnTx(tx, contexto, {
    origen: { tipo: "EJEMPLAR_DE_TICKET", id: datos.ejemplarId },
    accion: "cuentas.cerrar",
    depositoId: deposito.depositoId,
    hechoEn: contexto.ahora,
    fechaDeNegocio: datos.fechaDeNegocio,
    renglones: renglones.valor,
    confirmoExistenciaNegativa: datos.confirmoExistenciaNegativa,
  });
  if (salida.ok) return ok(null);
  // El rechazo por existencia negativa sin confirmar tiene su error propio (la pantalla pide confirmar y reenvía); el resto de stock, como siempre.
  return typeof salida.error === "object" &&
    salida.error.error === "EXISTENCIA_NEGATIVA_SIN_CONFIRMAR"
    ? err(salida.error as ExistenciaNegativaSinConfirmar)
    : err({ error: "STOCK_FALLIDO", causa: salida.error });
}

/**
 * `cerrarCuenta` (E4 §3.4 y §3.5): cierra la cuenta y emite el ticket interno SIN cobro (queda `EMITIDO`; en el mostrador, cerrar y cobrar
 * es un solo acto de la fase B). Orden: guard (`cuentas.cerrar`), la empresa opera, la cuenta existe, la sucursal está en el alcance, la
 * jornada está abierta; entonces la decisión pura (`decidirCierre`) y, en la MISMA transacción: `UPDATE cuenta … WHERE estado = 'ABIERTA'`
 * (0 filas → otro la cerró: se devuelve su ticket), el número de la sucursal (`numerador_ticket`, sin huecos: si algo falla después se
 * revierte y el número no se consume), el ticket (la base fija la fecha de negocio por reloj) y su ejemplar original con el total
 * redondeado UNA vez y repartido por restos mayores. Total 0 exige `VENTA_A_CERO` y el ticket nace `CORTESIA`. Repetir devuelve el
 * mismo ticket. Audita `CUENTA_CERRADA` y `TICKET_EMITIDO` (y `CORTESIA_REGISTRADA` si hay una línea o un total a $0). Con stock cableado y
 * líneas que descuentan, escribe además la salida de stock del ejemplar (`descontarStock`), todo o nada.
 */
export async function cerrarCuentaEnTx(
  tx: TxDeVentas,
  contexto: ContextoOperativo,
  persona: PersonaId,
  entrada: EntradaDeCerrarCuenta,
  opciones: OpcionesDeLaVenta = {},
): Promise<R<SalidaDeCerrarCuenta>> {
  const { empresaId } = contexto;
  const ids = exigirUuid(entrada.cuentaId, entrada.ejemplarId);
  if (!ids.ok) return ids;

  const cuenta = await tx.cuentas.obtener(empresaId, cuentaId(entrada.cuentaId));
  if (cuenta === null) return err("CUENTA_NO_ENCONTRADA");
  const alcance = await exigirAlcance(tx, contexto, cuenta.sucursalId);
  if (!alcance.ok) return alcance;
  const jornada = await exigirJornadaAbierta(tx, contexto, cuenta.sucursalId, opciones.jornada);
  if (!jornada.ok) return jornada;
  const confirmaciones = confirmacionesDesdeTexto(entrada.confirmaciones);
  if (!confirmaciones.ok) return confirmaciones;

  const lineas = await tx.cuentas.lineasDeCuenta(empresaId, cuenta.id);
  const calculado = calcularLasLineas(lineas);
  const vigentes = lineas.filter((l) => l.estado === "VIGENTE");
  const decision = decidirCierre({
    estadoDeLaCuenta: cuenta.estado,
    total: calculado.total,
    preciosDeLasLineasVigentes: vigentes.map((l) => precioUnitarioDesdeTexto(l.precioUnitario)),
    confirmaciones: confirmaciones.valor,
  });
  if (!decision.ok) return decision;

  const yaEmitido = async (): Promise<R<SalidaDeCerrarCuenta>> => {
    const ticket = await tx.tickets.obtenerPorCuenta(empresaId, cuenta.id);
    if (ticket === null) {
      // Sin ticket: otro la anuló un instante antes (la cerrada siempre tiene el suyo).
      const actual = await tx.cuentas.obtener(empresaId, cuenta.id);
      if (actual !== null && actual.estado === "ANULADA") return err("CUENTA_ANULADA");
      throw new Error("la cuenta está cerrada pero no tiene ticket");
    }
    // Un cierre ya hecho a nombre de OTRO cliente no se devuelve como si fuera este: la misma cuenta con otro cliente es un pedido distinto (`CLAVE_REUTILIZADA`). El mismo cliente, o ninguno, devuelve el ticket tal como quedó.
    if (entrada.clienteId !== undefined && ticket.cargadoAParteId !== entrada.clienteId) {
      return err("CLAVE_REUTILIZADA");
    }
    return ok(await salidaDelTicketExistente(tx, empresaId, ticket));
  };
  if (decision.valor.tipo === "YA_CERRADA") return yaEmitido();
  const { estadoDelTicket, cortesia } = decision.valor;

  // Cerrar a nombre de un cliente carga ese total a su cuenta: tiene que ser el que vio quien cierra. Va después de la idempotencia y antes de tocar nada.
  if (entrada.clienteId !== undefined) {
    if (entrada.totalEsperado === undefined) return err("ENTRADA_INVALIDA");
    if (entrada.totalEsperado.moneda !== ARS) return err("MONEDA_NO_SOPORTADA");
    if (!FORMA_DEL_IMPORTE.test(entrada.totalEsperado.monto)) return err("IMPORTE_INVALIDO");
    if (calculado.total.unidades !== importeDesdeTexto(ARS, entrada.totalEsperado.monto).unidades) {
      return err({ error: "TOTAL_CAMBIO", totalActual: importeAJson(calculado.total) });
    }
  }

  // El cliente se valida DESPUÉS de saber que esta transacción va a cerrar (un cierre repetido o perdido devuelve el ticket que ya existe) y ANTES de tocar nada. Cualquier
  // motivo (no existe, es de otra empresa, está inactiva o anonimizada, no es cliente, id mal formado) es el mismo `CLIENTE_NO_VALIDO`: no cuenta qué hay en otra empresa.
  if (entrada.clienteId !== undefined) {
    const cliente = await directorio.parteParaOperacion(
      tx,
      empresaId,
      entrada.clienteId,
      "CUSTOMER",
    );
    if (!cliente.ok) return err("CLIENTE_NO_VALIDO");
    // Cerrar a nombre de un cliente carga la venta a su cuenta: sin el puerto de la cuenta corriente no se cierra (nace cerrado).
    if (opciones.cuentaCorriente === undefined) return err("CUENTA_CORRIENTE_NO_DISPONIBLE");
  }

  const cerrada = await tx.cuentas.cerrar(empresaId, cuenta.id, persona, contexto.ahora);
  if (!cerrada) return yaEmitido();
  const numero = await tx.tickets.siguienteNumero(empresaId, cuenta.sucursalId);
  const total = importeAJson(calculado.total).monto;
  const ticket = await tx.tickets.insertar(empresaId, {
    sucursalId: cuenta.sucursalId,
    cuentaId: cuenta.id,
    numero,
    estado: estadoDelTicket,
    total,
    emitidoPor: persona,
    emitidoEn: contexto.ahora,
    sesionDeCajaId: opciones.sesionDeCajaId,
    cargadoAParteId: entrada.clienteId,
    servicioId: cuenta.servicioId,
  });
  const original = ejemplarId(entrada.ejemplarId);
  await tx.tickets.insertarEjemplar(empresaId, {
    id: original,
    ticketId: ticket.id,
    numeroDeEjemplar: 1,
    tipo: "ORIGINAL",
    total,
    ejemplarBaseId: null,
    creadoPor: persona,
    creadoEn: contexto.ahora,
    renglones: calculado.renglones.map((r) => {
      const linea = vigentes.find((l) => l.id === r.id);
      if (linea === undefined) throw new Error("un renglón no corresponde a una línea vigente");
      return {
        lineaCuentaId: linea.id,
        cantidad: cantidadATexto(cantidadDesdeTexto(linea.cantidad)),
        importe: importeAJson(r.importe).monto,
      };
    }),
  });
  const descontado = await descontarStock(tx, contexto, opciones.stock, {
    sucursalId: cuenta.sucursalId,
    vigentes,
    ejemplarId: original,
    fechaDeNegocio: ticket.fechaNegocio,
    confirmoExistenciaNegativa: confirmaciones.valor.includes("EXISTENCIA_NEGATIVA"),
  });
  if (!descontado.ok) return descontado;
  await tx.auditoria.registrar({
    empresaId,
    actorPersonaId: persona,
    accion: "CUENTA_CERRADA",
    entidad: "cuenta_consumo",
    entidadId: cuenta.id,
    antes: { estado: "ABIERTA" },
    despues: { estado: "CERRADA", total, ticketId: ticket.id },
  });
  await tx.auditoria.registrar({
    empresaId,
    actorPersonaId: persona,
    accion: "TICKET_EMITIDO",
    entidad: "ticket",
    entidadId: ticket.id,
    despues: {
      cuentaId: cuenta.id,
      sucursalId: cuenta.sucursalId,
      numero,
      fechaNegocio: ticket.fechaNegocio,
      estado: estadoDelTicket,
      total,
      ejemplarId: original,
      ...(entrada.clienteId === undefined ? {} : { clienteId: entrada.clienteId }),
    },
  });
  if (cortesia !== null) {
    await tx.auditoria.registrar({
      empresaId,
      actorPersonaId: persona,
      accion: "CORTESIA_REGISTRADA",
      entidad: "ticket",
      entidadId: ticket.id,
      despues: {
        tipo: cortesia,
        numero,
        lineas: vigentes
          .filter((l) => precioUnitarioDesdeTexto(l.precioUnitario).unidades === 0n)
          .map((l) => l.id),
      },
    });
  }
  // El cargo va AL FINAL de lo que escribe el cierre (el libro serializa el saldo del cliente hasta que confirme): si la cuenta no deja cargar, se revierte TODO el cierre.
  if (entrada.clienteId !== undefined && opciones.cuentaCorriente !== undefined) {
    const cargo = await opciones.cuentaCorriente.cargarEnTx(tx, contexto, {
      clienteId: entrada.clienteId,
      ticketId: ticket.id,
      sucursalId: cuenta.sucursalId,
      total,
      fechaDeNegocio: ticket.fechaNegocio,
      aprobacion: entrada.aprobacionDelExceso,
    });
    if (!cargo.ok) return cargo;
  }
  return ok({
    ticketId: ticket.id,
    ejemplarId: original,
    numero,
    numeroDeCorreccion: 0,
    estado: estadoDelTicket,
    fechaNegocio: ticket.fechaNegocio,
    total: { moneda: "ARS", monto: total },
    yaEstabaCerrada: false,
    ...(entrada.clienteId === undefined ? {} : { clienteId: entrada.clienteId }),
  });
}

async function cerrar(
  tx: TxDeVentas,
  dependencias: DependenciasDeVentas,
  contexto: ContextoOperativo,
  entrada: EntradaDeCerrarCuenta,
): Promise<R<SalidaDeCerrarCuenta>> {
  // Cerrar a nombre de un cliente (CC-2) pide además la acción de cargar a cuenta, que el servidor comprueba aunque el pedido traiga el cliente en cualquier forma.
  const persona = await prepararComando(
    tx,
    contexto,
    dependencias.reglas,
    entrada.clienteId === undefined
      ? ["cuentas.cerrar"]
      : ["cuentas.cerrar", "cuenta_corriente.cargar_a_cuenta"],
  );
  if (!persona.ok) return persona;
  return cerrarCuentaEnTx(tx, contexto, persona.valor, entrada, {
    stock: dependencias.stock,
    cuentaCorriente: dependencias.cuentaCorriente,
  });
}

export function armarCerrarCuenta(dependencias: DependenciasDeVentas) {
  return async function cerrarCuenta(
    contexto: ContextoOperativo,
    entrada: EntradaDeCerrarCuenta,
  ): Promise<R<SalidaDeCerrarCuenta>> {
    const resultado = await dependencias.transacciones.ejecutar({ contexto }, (tx) =>
      cerrar(tx, dependencias, contexto, entrada),
    );
    return traducir(resultado, dependencias.stock);
  };
}
