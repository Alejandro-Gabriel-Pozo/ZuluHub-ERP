import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { sumarDiasCiviles, type FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import { fechaDeNegocio } from "../../../primitivas/tiempo/fecha-de-negocio";
import type { TipoDeComprobante } from "../dominio/comprobante-emitido";
import type { Ambiente } from "../dominio/comprobante-nuevo";
import type { DatosConsultados } from "../dominio/estados-de-comprobante";
import { intentoId, solicitudId, type PuntoDeVentaId } from "../dominio/identificadores";
import { coincideConLoRegistrado } from "../dominio/reconciliacion-de-comprobante";
import type { ComprobanteGuardado } from "../persistencia/repositorio-de-comprobantes";
import {
  encolarValidacion,
  type TiemposLimite,
  type TxDeFacturacion,
} from "./contrato-de-facturacion";
import type {
  EmisionElectronica,
  ErrorDeEmision,
  PuntoDeVentaParaEmision,
} from "./emision-electronica";
import { consultarConLimite, idDeIntento } from "./llamadas-a-arca";
import { contenidoEnVuelo } from "./reconciliar-comprobantes";

/**
 * Antes de resincronizar una serie se pregunta a ARCA por cada número que sus comprobantes sin resolver ya intentaron (dueño, 29/12/2026: «si es
 * nuestro, lo registra; no emite otro»). Sin esto, un pedido que ARCA procesó tarde se reenviaría con otro número: dos comprobantes.
 */

/** Cuántos comprobantes sin resolver de la serie se preguntan en una resincronización. */
const SIN_RESOLVER_POR_RESINCRONIZACION = 200;
/** Tope de días que se admiten para la fecha de un comprobante sin resolver. */
const DIAS_POSIBLES = 60;

export type Serie = Readonly<{
  puntoDeVentaId: PuntoDeVentaId;
  tipo: TipoDeComprobante;
  ambiente: Ambiente;
}>;

/** Un número que un comprobante sin resolver llegó a pedirle a ARCA, y las fechas que pudo haber llevado. */
export type NumeroIntentado = Readonly<{
  comprobante: ComprobanteGuardado;
  numero: bigint;
  fechas: readonly FechaCivil[];
}>;

/** Lo que ARCA contestó de un número intentado; `datos` solo si es el nuestro. */
export type NumeroConsultado = NumeroIntentado &
  Readonly<{
    desenlace: "ENCONTRADO" | "NO_ENCONTRADO";
    consultadoEn: Date;
    propio: Readonly<{ datos: DatosConsultados; codigo: string; vence: FechaCivil }> | null;
  }>;

/** Los números que ese comprobante ya le pidió a ARCA, con las fechas que pudo haber llevado cada uno. */
export async function numerosDelComprobante(
  tx: TxDeFacturacion,
  contexto: ContextoOperativo,
  comprobante: ComprobanteGuardado,
): Promise<readonly NumeroIntentado[]> {
  const { empresaId } = contexto;
  const empresa = await tx.empresas.obtener(empresaId);
  if (empresa === null) throw new Error(`la empresa ${empresaId} no es visible`);
  const diaDe = (instante: Date): FechaCivil => {
    const dia = fechaDeNegocio(instante, empresa.zonaHoraria, "00:00");
    if (!dia.ok) throw new RangeError(`no hay fecha del intento: ${dia.error}`);
    return dia.valor;
  };
  const antesDe = (dia: FechaCivil): FechaCivil => {
    const anterior = sumarDiasCiviles(dia, -1);
    if (!anterior.ok) throw new RangeError("no hay día anterior al del intento");
    return anterior.valor;
  };
  // Cuentan también las consultas: si el proceso murió a mitad del envío no quedó el intento de autorizar, solo la pregunta de la reconciliación por ese número.
  const ultimos = new Map<bigint, FechaCivil>();
  for (const i of await tx.intentos.delComprobante(empresaId, comprobante.id)) {
    if (i.numero === null || (i.operacion !== "AUTORIZAR" && i.operacion !== "CONSULTAR")) continue;
    const dia = diaDe(i.iniciadoEn);
    const visto = ultimos.get(i.numero);
    if (visto === undefined || dia > visto) ultimos.set(i.numero, dia);
  }
  // La fecha que ARCA tenga es la del día en que se reservó: entre el pedido del comprobante (o el día anterior, por la medianoche) y el último intento.
  const desde = antesDe(diaDe(comprobante.creadoEn));
  return [...ultimos].map(([numero, hasta]) => {
    const fechas: FechaCivil[] = [];
    for (let dia = hasta; dia >= desde && fechas.length < DIAS_POSIBLES; dia = antesDe(dia)) {
      fechas.push(dia);
    }
    return { comprobante, numero, fechas };
  });
}

/** Los números intentados por los comprobantes sin resolver de una serie. */
export async function numerosIntentados(
  tx: TxDeFacturacion,
  contexto: ContextoOperativo,
  serie: Serie,
): Promise<readonly NumeroIntentado[]> {
  const { empresaId } = contexto;
  const ids = await tx.comprobantes.sinResolverDeLaSerie(
    empresaId,
    serie,
    SIN_RESOLVER_POR_RESINCRONIZACION,
  );
  const intentados: NumeroIntentado[] = [];
  for (const id of ids) {
    const comprobante = await tx.comprobantes.obtener(empresaId, id);
    if (comprobante === null) throw new Error("un comprobante listado que no existe");
    intentados.push(...(await numerosDelComprobante(tx, contexto, comprobante)));
  }
  return intentados;
}

/** Pregunta por cada número. Si UNA consulta no responde, no se resincroniza: no saber no es «no está». */
export async function consultarLosIntentados(
  servicio: EmisionElectronica,
  puntoDeVenta: PuntoDeVentaParaEmision,
  tipo: TipoDeComprobante,
  intentados: readonly NumeroIntentado[],
  tiempos: TiemposLimite,
  ahora: () => Date,
): Promise<Resultado<readonly NumeroConsultado[], ErrorDeEmision>> {
  const consultados: NumeroConsultado[] = [];
  for (const intentado of intentados) {
    const consultadoEn = ahora();
    const r = await consultarConLimite(servicio, puntoDeVenta, tipo, intentado.numero, tiempos);
    if (r.tipo === "CONSULTA_FALLIDA") {
      return err({ codigo: "SERVICIO_NO_DISPONIBLE", detalle: r.detalle });
    }
    const { comprobante, numero, fechas } = intentado;
    const esPropio =
      r.tipo === "ENCONTRADO" &&
      fechas.includes(r.datos.fecha) &&
      coincideConLoRegistrado(
        {
          solicitud: solicitudId(comprobante.id),
          numero,
          fecha: r.datos.fecha,
          contenido: contenidoEnVuelo(comprobante),
        },
        r.datos,
      );
    consultados.push({
      ...intentado,
      desenlace: r.tipo,
      consultadoEn,
      propio:
        r.tipo === "ENCONTRADO" && esPropio
          ? { datos: r.datos, codigo: r.codigo, vence: r.vence }
          : null,
    });
  }
  return ok(consultados);
}

/**
 * De lo que ARCA contestó, lo que es de ESE comprobante: coincide en los datos y su número no lo tiene otro comprobante nuestro. Se mira dentro de
 * la transacción que escribe.
 */
export async function losPropios(
  tx: TxDeFacturacion,
  empresaId: ContextoOperativo["empresaId"],
  consultados: readonly NumeroConsultado[],
): Promise<
  readonly (NumeroConsultado & Readonly<{ propio: NonNullable<NumeroConsultado["propio"]> }>)[]
> {
  const propios: (NumeroConsultado &
    Readonly<{ propio: NonNullable<NumeroConsultado["propio"]> }>)[] = [];
  for (const c of consultados) {
    const { propio, comprobante: p } = c;
    if (propio === null) continue;
    const serie = { puntoDeVentaId: p.puntoDeVentaId, tipo: p.tipo, ambiente: p.ambiente };
    if (await tx.comprobantes.numeroDeOtro(empresaId, serie, c.numero, p.id)) continue;
    propios.push({ ...c, propio });
  }
  return propios;
}

/** La evidencia de las consultas, como intentos del comprobante. */
export async function guardarLasConsultas(
  tx: TxDeFacturacion,
  empresaId: ContextoOperativo["empresaId"],
  consultados: readonly NumeroConsultado[],
): Promise<void> {
  for (const c of consultados) {
    const { id } = c.comprobante;
    await tx.intentos.registrar({
      id: intentoId(idDeIntento(id, "CONSULTAR", c.numero, c.consultadoEn)),
      empresaId,
      comprobanteId: id,
      operacion: "CONSULTAR",
      numero: c.numero,
      desenlace: c.desenlace,
      mensajes: [],
      respuesta: null,
      huellaDelPedido: null,
      iniciadoEn: c.consultadoEn,
      duracionEnMs: 0,
    });
  }
}

/**
 * Registra como autorizado, con el número y el CAE de ARCA, un comprobante `PENDIENTE` o en `CONFLICTO` que ARCA tiene como nuestro. La base no
 * deja saltar a `AUTORIZADO`: pasa por `PENDIENTE` (si estaba en conflicto) y por `EN_VALIDACION` con ese número. Dejar la serie al día es de quien
 * llama, en la MISMA transacción.
 */
export async function autorizarElPropioEnTx(
  tx: TxDeFacturacion,
  contexto: ContextoOperativo,
  actual: ComprobanteGuardado,
  numero: bigint,
  propio: NonNullable<NumeroConsultado["propio"]>,
): Promise<Resultado<null, "VERSION_DESACTUALIZADA">> {
  const { empresaId, personaId, ahora } = contexto;
  const { id } = actual;
  let version = actual.version;
  if (actual.estado === "CONFLICTO") {
    const liberado = await tx.comprobantes.transicionar(empresaId, id, version, { a: "PENDIENTE" });
    if (liberado === null) return err("VERSION_DESACTUALIZADA");
    version = liberado.version;
  }
  const enValidacion = await tx.comprobantes.transicionar(empresaId, id, version, {
    a: "EN_VALIDACION",
    numeroReservado: numero,
    fechaEmision: propio.datos.fecha,
  });
  if (enValidacion === null) return err("VERSION_DESACTUALIZADA");
  const autorizado = await tx.comprobantes.transicionar(empresaId, id, enValidacion.version, {
    a: "AUTORIZADO",
    cae: propio.codigo,
    caeVence: propio.vence,
    autorizadoEn: ahora,
    resueltoPor: "RECONCILIACION",
  });
  if (autorizado === null) return err("VERSION_DESACTUALIZADA");
  await tx.auditoria.registrar({
    empresaId,
    actorPersonaId: personaId,
    accion: "COMPROBANTE_AUTORIZADO",
    entidad: "comprobante",
    entidadId: id,
    antes: { estado: actual.estado },
    despues: {
      estado: autorizado.estado,
      resolucion: "AUTORIZADO_POR_CONSULTA",
      numero: numero.toString(),
      cae: propio.codigo,
      caeVence: propio.vence,
    },
  });
  return ok(null);
}

/**
 * Guarda la evidencia y registra los que ARCA tiene como nuestros. Va en la MISMA transacción que la resincronización, que deja la serie al día.
 * Si un comprobante cambió desde que se preguntó, no se escribe nada.
 */
export async function registrarLosPropiosEnTx(
  tx: TxDeFacturacion,
  contexto: ContextoOperativo,
  consultados: readonly NumeroConsultado[],
): Promise<Resultado<number, "VERSION_DESACTUALIZADA">> {
  const { empresaId } = contexto;
  await guardarLasConsultas(tx, empresaId, consultados);
  const registrados = new Set<string>();
  const numeros = new Set<bigint>();
  for (const c of await losPropios(tx, empresaId, consultados)) {
    const { id } = c.comprobante;
    // Dos pendientes idénticos que pidieron el mismo número: se registra uno solo.
    if (registrados.has(id) || numeros.has(c.numero)) continue;
    const actual = await tx.comprobantes.obtener(empresaId, id);
    if (actual === null || actual.version !== c.comprobante.version) {
      return err("VERSION_DESACTUALIZADA");
    }
    const r = await autorizarElPropioEnTx(tx, contexto, actual, c.numero, c.propio);
    if (!r.ok) return r;
    registrados.add(id);
    numeros.add(c.numero);
  }
  return ok(registrados.size);
}

/** Cuántos pendientes de la serie reencola una resincronización (el resto lo levanta la reconciliación). */
const PENDIENTES_POR_RESINCRONIZACION = 200;

/** Con la serie libre, los `PENDIENTE` que quedan vuelven a la cola; los que ARCA ya tenía quedaron autorizados y no figuran. */
export async function reencolarLosPendientes(
  tx: TxDeFacturacion,
  empresaId: ContextoOperativo["empresaId"],
  serie: Serie,
): Promise<number> {
  const pendientes = await tx.comprobantes.pendientes(
    empresaId,
    {
      serie: {
        puntoDeVentaId: serie.puntoDeVentaId,
        tipo: serie.tipo,
        ambiente: serie.ambiente,
      },
    },
    PENDIENTES_POR_RESINCRONIZACION,
  );
  let reencolados = 0;
  for (const id of pendientes) {
    if (await encolarValidacion(tx, empresaId, id)) reencolados += 1;
  }
  return reencolados;
}
