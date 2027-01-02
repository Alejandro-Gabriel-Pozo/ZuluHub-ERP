import type { ContextoOperativo } from "../../../contexto/contexto";
import { importeATexto, importeDesdeTexto } from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import { huellaDeComando } from "../../../primitivas/libro/huella";
import { err, ok } from "../../../primitivas/resultado/resultado";
import { motivoDePrecioDesdeTexto } from "../../../primitivas/texto/motivo-de-precio";
import { comisionesDe } from "../../../primitivas/dinero/comision";
import type { Liquidacion } from "../persistencia/repositorio-de-liquidaciones";
import { baseDeLaHabitacion } from "./base-de-comision";
import { dejarConstancia, esId, exigirLaSucursal, prepararCaso, type R } from "./comun";
import type { DependenciasDeAgencias, TxDeAgencias } from "./contrato";
import { DECLARACIONES } from "./declaraciones";

export const MAXIMO_DE_HABITACIONES_POR_LIQUIDACION = 200;

/** Un importe en pesos, no negativo, en la forma guardada; `null` si no es eso. */
function importeLeido(texto: unknown): string | null {
  if (typeof texto !== "string" || !/^\d{1,16}(\.\d{1,2})?$/.test(texto)) return null;
  const [entero = "0", decimales = ""] = texto.split(".");
  return importeATexto(importeDesdeTexto(ARS, `${BigInt(entero)}.${decimales.padEnd(2, "0")}`));
}

export type EntradaDeLiquidar = Readonly<{
  /** Lo genera la pantalla por intento: es el id de la liquidación y la clave de idempotencia. */
  id: string;
  agenciaId: string;
  sucursalId: string;
  estadiaIds: readonly string[];
  /** El calculado que se estaba mirando: si el cálculo ya no da eso, no se registra. */
  calculadoVisto: string;
  /** Lo que el negocio decide pagar; si no es el calculado, lleva motivo. */
  importe: string;
  motivo: string | null;
}>;
export type SalidaDeLiquidar = Readonly<{ liquidacion: Liquidacion; yaExistia: boolean }>;

type Pedido = Readonly<{
  id: string;
  agenciaId: string;
  sucursalId: string;
  estadiaIds: readonly string[];
  calculadoVisto: string;
  importe: string;
  motivo: string | null;
  huella: string;
}>;

function leerPedido(entrada: EntradaDeLiquidar): R<Pedido> {
  const recibidos: readonly unknown[] = Array.isArray(entrada.estadiaIds) ? entrada.estadiaIds : [];
  if (![entrada.id, entrada.agenciaId, entrada.sucursalId, ...recibidos].every(esId)) {
    return err("IDENTIFICADOR_INVALIDO");
  }
  // Sin repetidos y en el orden del id: es el orden en que se toman los candados.
  const estadiaIds = [...new Set(recibidos.filter(esId).map((i) => i.toLowerCase()))].sort();
  if (estadiaIds.length === 0 || estadiaIds.length > MAXIMO_DE_HABITACIONES_POR_LIQUIDACION) {
    return err("NADA_PARA_LIQUIDAR");
  }
  const calculadoVisto = importeLeido(entrada.calculadoVisto);
  const importe = importeLeido(entrada.importe);
  if (calculadoVisto === null || importe === null) return err("IMPORTE_INVALIDO");
  let motivo: string | null = null;
  if (entrada.motivo !== null) {
    const leido = motivoDePrecioDesdeTexto(String(entrada.motivo));
    if (!leido.ok) return err("MOTIVO_INVALIDO");
    motivo = leido.valor;
  }
  if (importe !== calculadoVisto && motivo === null) return err("MOTIVO_INVALIDO");
  const agenciaId = entrada.agenciaId.toLowerCase();
  const sucursalId = entrada.sucursalId.toLowerCase();
  return ok({
    id: entrada.id.toLowerCase(),
    agenciaId,
    sucursalId,
    estadiaIds,
    calculadoVisto,
    importe,
    motivo,
    huella: huellaDeComando(
      "LIQUIDAR_AGENCIA",
      [agenciaId, sucursalId, calculadoVisto, importe, motivo],
      estadiaIds.map((i) => [i]),
    ),
  });
}

const repetido = (existente: Liquidacion, pedido: Pedido): R<SalidaDeLiquidar> =>
  existente.huella === pedido.huella
    ? ok({ liquidacion: existente, yaExistia: true })
    : err("CLAVE_REUTILIZADA");

async function registrar(
  tx: TxDeAgencias,
  dependencias: DependenciasDeAgencias,
  contexto: ContextoOperativo,
  pedido: Pedido,
): Promise<R<SalidaDeLiquidar>> {
  const { empresaId } = contexto;
  const previo = await prepararCaso(tx, contexto, dependencias.reglas, DECLARACIONES.liquidar);
  if (!previo.ok) return previo;
  const alcance = await exigirLaSucursal(tx, contexto, pedido.sucursalId);
  if (!alcance.ok) return alcance;
  const existente = await tx.liquidacionesDeAgencia.porId(empresaId, pedido.id);
  if (existente !== null) return repetido(existente, pedido);
  if ((await tx.agencias.porId(empresaId, pedido.agenciaId)) === null) {
    return err("AGENCIA_NO_ENCONTRADA");
  }

  // Primero todas las habitaciones, en orden: deshacer una salida, cambiar un precio o liquidar a la vez esperan.
  const estadias = [];
  for (const id of pedido.estadiaIds) {
    const estadia = await tx.estadias.bloquear(empresaId, id);
    if (estadia === null || estadia.sucursalId !== pedido.sucursalId) {
      return err("ESTADIA_NO_ENCONTRADA");
    }
    estadias.push(estadia);
  }
  // Con los candados tomados: si el mismo pedido ya entró mientras se esperaba, es un reintento.
  const entretanto = await tx.liquidacionesDeAgencia.porId(empresaId, pedido.id);
  if (entretanto !== null) return repetido(entretanto, pedido);

  const libres = await tx.asignacionesDeAgencia.sinLiquidar(
    empresaId,
    pedido.agenciaId,
    pedido.sucursalId,
  );
  const vigentes = await tx.asignacionesDeAgencia.vigentesDeEstadias(empresaId, pedido.estadiaIds);
  const lineas = [];
  for (const estadia of estadias) {
    if (estadia.estado !== "FINALIZADA") return err("ESTADIA_SIN_SALIDA");
    const asignacion = vigentes.find((a) => a.estadiaId === estadia.id);
    if (asignacion === undefined || asignacion.agenciaId !== pedido.agenciaId) {
      return err("ESTADIA_SIN_ESA_AGENCIA");
    }
    if (!libres.some((a) => a.id === asignacion.id)) return err("ESTADIA_YA_LIQUIDADA");
    const base = await baseDeLaHabitacion(tx, contexto, estadia, asignacion.porcentaje);
    // Liquidarla en cero la daría por pagada antes de tener precio.
    if (!base.conPrecio) return err("ESTADIA_SIN_PRECIO");
    lineas.push({ estadia, asignacion, base });
  }

  const comisiones = comisionesDe(lineas.map((l) => l.base));
  const calculado = importeATexto(comisiones.total);
  if (calculado !== pedido.calculadoVisto) return err("IMPORTE_CAMBIO");

  const entro = await tx.liquidacionesDeAgencia.insertar(empresaId, {
    id: pedido.id,
    sucursalId: pedido.sucursalId,
    agenciaId: pedido.agenciaId,
    importeCalculado: calculado,
    importe: pedido.importe,
    // Sin diferencia no hay nada que explicar.
    motivoDeAjuste: pedido.importe === calculado ? null : pedido.motivo,
    huella: pedido.huella,
    por: previo.valor.persona,
    liquidadaEn: contexto.ahora,
  });
  if (!entro) {
    const otra = await tx.liquidacionesDeAgencia.porId(empresaId, pedido.id);
    return otra === null ? err("CLAVE_REUTILIZADA") : repetido(otra, pedido);
  }
  await tx.liquidacionesDeAgencia.insertarRenglones(
    empresaId,
    pedido.sucursalId,
    lineas.map((l, i) => ({
      liquidacionId: pedido.id,
      asignacionId: l.asignacion.id,
      estadiaId: l.estadia.id,
      base: importeATexto(l.base.base),
      porcentaje: l.asignacion.porcentaje,
      comision: importeATexto(comisiones.partes[i] ?? comisiones.total),
    })),
  );
  const liquidacion = await tx.liquidacionesDeAgencia.porId(empresaId, pedido.id);
  if (liquidacion === null) throw new Error("la liquidación recién escrita no se puede leer");
  await dejarConstancia(tx, contexto, previo.valor.persona, {
    accion: "COMISION_DE_AGENCIA_LIQUIDADA",
    entidad: "liquidacion_de_agencia",
    entidadId: liquidacion.id,
    antes: null,
    despues: {
      sucursalId: liquidacion.sucursalId,
      agenciaId: liquidacion.agenciaId,
      moneda: liquidacion.moneda,
      importeCalculado: liquidacion.importeCalculado,
      importe: liquidacion.importe,
      motivo: liquidacion.motivoDeAjuste,
      habitaciones: lineas.length,
    },
  });
  return ok({ liquidacion, yaExistia: false });
}

/**
 * Registrar la comisión que se le paga a una agencia por habitaciones que ya salieron (guard `agencias.liquidar`; la sucursal en el alcance). NO mueve caja ni cuenta corriente: solo registra
 * (DEC-RES-241). Repetición (`CLAVE_DE_IDEMPOTENCIA`): el mismo pedido devuelve la ya registrada; el mismo id con otros datos es `CLAVE_REUTILIZADA`. Concurrencia: las habitaciones se toman
 * `FOR UPDATE` en orden, y la base no deja una habitación en dos liquidaciones vigentes.
 */
export function armarLiquidar(dependencias: DependenciasDeAgencias) {
  return async function liquidar(
    contexto: ContextoOperativo,
    entrada: EntradaDeLiquidar,
  ): Promise<R<SalidaDeLiquidar>> {
    const pedido = leerPedido(entrada);
    if (!pedido.ok) return pedido;
    return dependencias.transacciones.ejecutar({ contexto }, (tx) =>
      registrar(tx, dependencias, contexto, pedido.valor),
    );
  };
}

export type EntradaDeAnularLiquidacion = Readonly<{ id: string; motivo: string }>;
export type SalidaDeAnular = Readonly<{ liquidacion: Liquidacion; yaEstaba: boolean }>;

/**
 * Anular una liquidación con su motivo (guard `agencias.anular_liquidacion`; la sucursal en el alcance): sus habitaciones quedan otra vez sin liquidar. No se borra nada. Repetición (`YA_ESTABA`):
 * anular una anulada no escribe ni audita. Concurrencia: la liquidación se toma `FOR UPDATE`.
 */
export function armarAnularLiquidacion(dependencias: DependenciasDeAgencias) {
  return async function anularLiquidacion(
    contexto: ContextoOperativo,
    entrada: EntradaDeAnularLiquidacion,
  ): Promise<R<SalidaDeAnular>> {
    if (!esId(entrada.id)) return err("IDENTIFICADOR_INVALIDO");
    const motivo = motivoDePrecioDesdeTexto(String(entrada.motivo));
    if (!motivo.ok) return err("MOTIVO_INVALIDO");
    const { empresaId } = contexto;
    return dependencias.transacciones.ejecutar(
      { contexto },
      async (tx): Promise<R<SalidaDeAnular>> => {
        const previo = await prepararCaso(
          tx,
          contexto,
          dependencias.reglas,
          DECLARACIONES.anularLiquidacion,
        );
        if (!previo.ok) return previo;
        const actual = await tx.liquidacionesDeAgencia.bloquear(empresaId, entrada.id);
        if (actual === null) return err("LIQUIDACION_NO_ENCONTRADA");
        const alcance = await exigirLaSucursal(tx, contexto, actual.sucursalId);
        if (!alcance.ok) return alcance;
        if (actual.anuladaEn !== null) return ok({ liquidacion: actual, yaEstaba: true });
        await tx.liquidacionesDeAgencia.anular(empresaId, actual.id, {
          por: previo.valor.persona,
          en: contexto.ahora,
          motivo: motivo.valor,
        });
        const liquidacion = await tx.liquidacionesDeAgencia.porId(empresaId, actual.id);
        if (liquidacion === null) throw new Error("la liquidación anulada no se puede leer");
        await dejarConstancia(tx, contexto, previo.valor.persona, {
          accion: "LIQUIDACION_DE_AGENCIA_ANULADA",
          entidad: "liquidacion_de_agencia",
          entidadId: liquidacion.id,
          antes: { importe: actual.importe, anulada: false },
          despues: { importe: liquidacion.importe, anulada: true, motivo: motivo.valor },
        });
        return ok({ liquidacion, yaEstaba: false });
      },
    );
  };
}
