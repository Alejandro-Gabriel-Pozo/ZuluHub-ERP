import type { ContextoOperativo } from "../../../contexto/contexto";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import {
  importeATexto,
  importeCero,
  restar,
  type Importe,
} from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import { esUuidCanonico } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import {
  conSigno,
  imputarEnTx,
  registrarAsientoEnTx,
  type ErrorDelLibro,
  type TxDeSaldos,
} from "../../saldos_de_partes/publico";
import {
  CLASE_DEL_CARGO_DE_FACTURA,
  ORIGEN_DEL_CARGO_DE_FACTURA,
} from "../dominio/cargo-de-factura";
import { CLASE_DEL_CARGO_DE_VENTA, ORIGEN_DEL_CARGO_DE_VENTA } from "../dominio/cargo-de-venta";
import { CLASE_DEL_CREDITO_A_FAVOR } from "../dominio/cobranza-a-cuenta";
import {
  CLASE_DE_LA_NOTA_DE_CREDITO_DE_VENTA,
  ORDEN_DEL_EXCEDENTE_DE_LA_NOTA,
  ORDEN_DE_LA_NOTA_IMPUTADA,
  ORIGEN_DE_LA_NOTA_DE_CREDITO_DE_VENTA,
  asignableALaCuenta,
  asignableALaFactura,
  claveDeLaImputacionDeLaNota,
  claveDeLaNotaImputada,
  claveDelExcedenteDeLaNota,
  repartirLaNotaDeCredito,
} from "../dominio/nota-de-credito-de-venta";
import type {
  MotivoSinEfecto,
  RepositorioDeNotasAplicadas,
} from "../persistencia/repositorio-de-notas-aplicadas";
import type { RepositorioDeCuentasDeClientes } from "../persistencia/repositorio-de-cuentas";
import { repetirSiOtroGano } from "./comun";
import { asignadoVigenteDelTicketEnTx } from "./reabrir-deuda-del-ticket";

/** Lo que la aplicación de una nota necesita de la transacción de quien la llama (la composición, que ya tomó el ticket `FOR UPDATE`): el libro entero, la ficha del cliente y la marca. */
export type TxDeNotaDeCredito = TxDeSaldos &
  Readonly<{
    cuentasDeClientes: Pick<RepositorioDeCuentasDeClientes, "obtenerPorParteParaActualizar">;
    notasAplicadas: RepositorioDeNotasAplicadas;
  }>;

export type EntradaDeAplicarNotaDeCredito = Readonly<{
  /** La nota de crédito AUTORIZADA (el comprobante). */
  comprobanteId: string;
  /** El ticket cuya factura corrige la nota; `null` si no corrige la de ningún ticket. */
  ticketId: string | null;
  /** La factura emitida a mano y cargada a la cuenta que corrige la nota (B; DEC-CCL-022); `null` si no corrige una. Con ticket Y factura, el dato está roto. */
  facturaId?: string | null;
  /** La factura que corrige la nota ya fue reemplazada por otra del mismo ticket: la nota no toca la deuda. */
  facturaReemplazada?: boolean;
  /** El total de la nota. */
  nota: Importe;
  /** Lo que la factura del ticket tiene acreditado EN FIRME (esta nota incluida), y lo ya devuelto en la caja (con y sin nota): ambos los lee la composición con el ticket ya tomado. */
  acreditadoFirme: Importe;
  devueltoEnCaja: Importe;
  /** La cobranza y las devoluciones que componen lo devuelto, para la auditoría; `null` si el ticket no se cobró en la caja. */
  vinculo?: Readonly<{ cobranzaId: string; devolucionIds: readonly string[] }> | null;
}>;

export type ErrorAlAplicarNotaDeCredito = ErrorDelLibro | "ACTOR_REQUERIDO" | "DATOS_INVALIDOS";

export type NotaAplicada = Readonly<{
  resultado: "APLICADA" | "SIN_EFECTO";
  asignado: Importe;
  /** `true`: ya estaba marcada; no se escribió nada. */
  yaExistia: boolean;
}>;

/**
 * C1 (dueño, 17/12/2026; DEC-CCL-020): una nota de crédito de venta AUTORIZADA baja lo que el cliente debe del ticket por su importe, con registro; lo que sobra queda como saldo a favor registrado. DENTRO de la
 * transacción de quien llama (la composición: ya autorizó con el actor, ya tomó el ticket `FOR UPDATE` y ya leyó lo acreditado y lo devuelto; este orden es el de `devolverDinero`: ticket, ficha, libro). Orden:
 *  1. Idempotencia: con marca para esa nota, no se escribe nada (`yaExistia`); la única de la base arbitra dos aplicaciones a la vez.
 *  2. Sin ticket, sin cargo a cuenta (o anulado), o nada que asignar: marca `SIN_EFECTO` con su motivo, sin error (el cliente sin cuenta no es un fallo).
 *  3. La ficha del cliente `FOR UPDATE` y lo asignado a la cuenta se acota a lo que el ticket CARGÓ a cuenta corriente (`asignableALaCuenta`): la parte pagada con otros medios sale por «devolver», no acá.
 *  4. El asiento NOTA_DE_CREDITO_DE_VENTA (−) por lo imputado, imputado al cargo; y, si sobra, el CREDITO_A_FAVOR (−) por el excedente, sin imputar. Todo, la marca y la auditoría, o nada.
 * B (DEC-CCL-022): sin ticket, la nota puede corregir una FACTURA emitida a mano y cargada a la cuenta (A): mismo reparto, contra el cargo de la factura y acotado a que las notas de esa factura no asignen más que su total.
 * El actor es la persona del contexto (quien emitió la nota): sin persona, falla cerrado. Sin importes con signo equivocado ni decimales: centavos enteros.
 */
export async function aplicarNotaDeCreditoEnTx(
  tx: TxDeNotaDeCredito,
  contexto: ContextoOperativo,
  entrada: EntradaDeAplicarNotaDeCredito,
): Promise<Resultado<NotaAplicada, ErrorAlAplicarNotaDeCredito>> {
  const persona = contexto.personaId;
  if (persona === null) return err("ACTOR_REQUERIDO");
  const { empresaId, ahora } = contexto;
  const facturaId = entrada.facturaId ?? null;
  if (
    !esUuidCanonico(entrada.comprobanteId) ||
    (entrada.ticketId !== null && !esUuidCanonico(entrada.ticketId)) ||
    (facturaId !== null && (!esUuidCanonico(facturaId) || entrada.ticketId !== null)) ||
    entrada.nota.unidades <= 0n ||
    entrada.nota.moneda !== ARS ||
    entrada.acreditadoFirme.moneda !== ARS ||
    entrada.devueltoEnCaja.moneda !== ARS
  ) {
    return err("DATOS_INVALIDOS");
  }
  const cero = importeCero(ARS);
  // El rastro que une la nota con lo ya devuelto en la caja, en la auditoría de la misma transacción.
  const devueltoAlAplicar =
    entrada.vinculo === undefined || entrada.vinculo === null
      ? {}
      : {
          cobranzaId: entrada.vinculo.cobranzaId,
          devueltoEnCaja: importeATexto(entrada.devueltoEnCaja),
          devolucionIds: entrada.vinculo.devolucionIds,
        };

  const previa = await tx.notasAplicadas.deLaNota(empresaId, entrada.comprobanteId);
  if (previa !== null) {
    return ok({ resultado: previa.resultado, asignado: previa.asignado, yaExistia: true });
  }

  const sinEfecto = async (motivo: MotivoSinEfecto): Promise<Resultado<NotaAplicada, never>> => {
    await tx.notasAplicadas.insertar({
      empresa: empresaId,
      comprobanteId: entrada.comprobanteId,
      resultado: "SIN_EFECTO",
      motivoSinEfecto: motivo,
      ticketId: null,
      facturaId: null,
      asignado: cero,
      imputado: cero,
      excedente: cero,
      asientoId: null,
      excedenteAsientoId: null,
      aplicadaPor: persona,
      aplicadaEn: ahora,
    });
    await tx.auditoria.registrar({
      empresaId,
      actorPersonaId: persona,
      accion: "cuenta_corriente.nota_de_credito_sin_efecto",
      entidad: "nota_de_credito_aplicada_a_cuenta",
      entidadId: entrada.comprobanteId,
      despues: { comprobanteId: entrada.comprobanteId, motivo, ...devueltoAlAplicar },
    });
    return ok({ resultado: "SIN_EFECTO", asignado: cero, yaExistia: false });
  };

  if (entrada.ticketId === null && facturaId === null) return sinEfecto("SIN_TICKET");
  if (entrada.facturaReemplazada === true) return sinEfecto("FACTURA_REEMPLAZADA");
  const cargo =
    facturaId === null
      ? await tx.asientos.porOrigen(
          empresaId,
          ORIGEN_DEL_CARGO_DE_VENTA,
          entrada.ticketId as string,
          1,
        )
      : await tx.asientos.porOrigen(empresaId, ORIGEN_DEL_CARGO_DE_FACTURA, facturaId, 1);
  const claseDelCargo = facturaId === null ? CLASE_DEL_CARGO_DE_VENTA : CLASE_DEL_CARGO_DE_FACTURA;
  if (cargo === null || cargo.clase !== claseDelCargo) {
    return sinEfecto("SIN_CARGO_A_CUENTA");
  }
  const estado = await tx.saldos.estadoDeAsiento(empresaId, cargo.id);
  if (estado === null || estado.anulado) return sinEfecto("SIN_CARGO_A_CUENTA");

  // La ficha del cliente se toma ANTES de leer lo que falta cobrar: un cobro o una anulación a la vez se turnan con esta aplicación.
  await tx.cuentasDeClientes.obtenerPorParteParaActualizar(empresaId, cargo.parteId);
  const estadoActual = await tx.saldos.estadoDeAsiento(empresaId, cargo.id);
  if (estadoActual === null || estadoActual.anulado) return sinEfecto("SIN_CARGO_A_CUENTA");

  const asignable =
    facturaId === null
      ? asignableALaCuenta({
          nota: entrada.nota,
          importeDelCargo: cargo.importe,
          yaAsignadoDelTicket: await asignadoVigenteDelTicketEnTx(
            tx,
            empresaId,
            entrada.ticketId as string,
          ),
          acreditadoFirme: entrada.acreditadoFirme,
          devuelto: entrada.devueltoEnCaja,
        })
      : asignableALaFactura({
          nota: entrada.nota,
          importeDelCargo: cargo.importe,
          yaAsignadoDeLaFactura: await tx.notasAplicadas.asignadoDeLaFactura(empresaId, facturaId),
        });
  if (asignable.unidades <= 0n) return sinEfecto("NADA_QUE_ASIGNAR");

  const pendiente = restar(estadoActual.tope, estadoActual.imputado);
  const reparto = repartirLaNotaDeCredito(asignable, pendiente);
  if (!reparto.ok) return err("DATOS_INVALIDOS");
  const { imputado, excedente } = reparto.valor;

  const distribucionDelCargo = await tx.asientos.distribucionDe(empresaId, cargo.id);
  const centro = distribucionDelCargo[0]?.centroDeCosto;
  if (centro === undefined) throw new Error("invariante rota: un cargo sin distribución");

  let asientoId: string | null = null;
  if (imputado.unidades > 0n) {
    const nota = await registrarAsientoEnTx(tx, contexto, {
      parteId: cargo.parteId,
      sentido: "A_COBRAR",
      clase: CLASE_DE_LA_NOTA_DE_CREDITO_DE_VENTA,
      importe: restar(cero, imputado),
      origen: {
        tipo: ORIGEN_DE_LA_NOTA_DE_CREDITO_DE_VENTA,
        id: entrada.comprobanteId,
        orden: ORDEN_DE_LA_NOTA_IMPUTADA,
      },
      venceEl: null,
      clave: claveDeLaNotaImputada(entrada.comprobanteId),
      hechoEn: ahora,
      distribucion: conSigno([{ centroDeCosto: centro, importe: imputado }], "-"),
    });
    if (!nota.ok) return nota;
    asientoId = nota.valor.asientoId;
    const imputacion = await imputarEnTx(tx, contexto, {
      saldanteId: asientoId,
      repartos: [{ saldadoId: cargo.id, importe: imputado }],
      clave: claveDeLaImputacionDeLaNota(entrada.comprobanteId),
    });
    if (!imputacion.ok) return imputacion;
  }
  let excedenteAsientoId: string | null = null;
  if (excedente.unidades > 0n) {
    const aFavor = await registrarAsientoEnTx(tx, contexto, {
      parteId: cargo.parteId,
      sentido: "A_COBRAR",
      clase: CLASE_DEL_CREDITO_A_FAVOR,
      importe: restar(cero, excedente),
      origen: {
        tipo: ORIGEN_DE_LA_NOTA_DE_CREDITO_DE_VENTA,
        id: entrada.comprobanteId,
        orden: ORDEN_DEL_EXCEDENTE_DE_LA_NOTA,
      },
      venceEl: null,
      clave: claveDelExcedenteDeLaNota(entrada.comprobanteId),
      hechoEn: ahora,
      distribucion: conSigno([{ centroDeCosto: centro, importe: excedente }], "-"),
    });
    if (!aFavor.ok) return aFavor;
    excedenteAsientoId = aFavor.valor.asientoId;
  }

  await tx.notasAplicadas.insertar({
    empresa: empresaId,
    comprobanteId: entrada.comprobanteId,
    resultado: "APLICADA",
    motivoSinEfecto: null,
    ticketId: entrada.ticketId,
    facturaId,
    asignado: asignable,
    imputado,
    excedente,
    asientoId,
    excedenteAsientoId,
    aplicadaPor: persona,
    aplicadaEn: ahora,
  });
  await tx.auditoria.registrar({
    empresaId,
    actorPersonaId: persona,
    accion: "cuenta_corriente.nota_de_credito_aplicada",
    entidad: "nota_de_credito_aplicada_a_cuenta",
    entidadId: entrada.comprobanteId,
    despues: {
      comprobanteId: entrada.comprobanteId,
      ticketId: entrada.ticketId,
      facturaId,
      nota: importeATexto(entrada.nota),
      asignado: importeATexto(asignable),
      imputado: importeATexto(imputado),
      excedente: importeATexto(excedente),
      ...devueltoAlAplicar,
    },
  });
  return ok({ resultado: "APLICADA", asignado: asignable, yaExistia: false });
}

/**
 * Dos aplicaciones de la MISMA nota a la vez (el barrido y el trabajo, o dos trabajos) chocan en una restricción única (la marca de la nota, la clave o el origen de un asiento, la clave de la imputación) en vez de verse
 * como conflicto de serialización: la segunda tomó su foto antes de que la primera confirmara y no puede ver su marca. Lo que corresponde es lo mismo que en la cobranza a cuenta: el otro ya ganó, así que se vuelve a
 * correr UNA vez la transacción completa, que ahora ve la marca y devuelve `yaExistia`. Quien llama a `aplicarNotaDeCreditoEnTx` envuelve con esto TODA su transacción (no solo esta función). Una segunda unicidad no
 * se repite: sale como el error que es. Previene que repetir la aplicación de una nota falle en vez de decir «ya estaba». Chequeo: `test/integracion/cuenta-corriente-nota-de-credito.test.ts` (CONCURRENCIA).
 */
const UNICAS_DE_LA_NOTA_DE_CREDITO = [
  "nota_aplicada_comprobante_uk",
  "asiento_de_saldo_clave_uk",
  "asiento_de_saldo_origen_uk",
  "imputacion_de_saldo_clave_uk",
] as const;

export function repetirSiLaNotaYaSeAplico<T, E>(
  correr: () => Promise<Resultado<T, E | ErrorDePersistencia>>,
): Promise<Resultado<T, E | ErrorDePersistencia>> {
  return repetirSiOtroGano(correr, UNICAS_DE_LA_NOTA_DE_CREDITO);
}
