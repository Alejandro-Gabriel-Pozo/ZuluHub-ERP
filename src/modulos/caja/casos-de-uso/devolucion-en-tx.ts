import type { ContextoOperativo } from "../../../contexto/contexto";
import { importeAJson, importeATexto, type Importe } from "../../../primitivas/dinero/importe";
import { sucursalId } from "../../../primitivas/identificadores/marca";
import type { PersonaId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { esErrorDePersistencia, type ErrorDePersistencia } from "../../../puertos/transacciones";
import { claveDeLinea, ORIGENES_DEVOLUBLES, type LineaDeDevolucion } from "../dominio/devolucion";
import { MEDIOS_ADMITIDOS_POR_CATEGORIA } from "../dominio/movimiento-de-dinero";
import type { ErrorAlEgresar } from "../egreso/contrato";
import { origenDeSalidaPorClave, registrarEgresoEnTx } from "../egreso/egreso-por-origen";
import { dejarConstancia } from "./comun";
import { exigirOrigenSinVinculo } from "./cobranza-sin-vinculo";
import type { MovimientoDeDineroNuevo } from "../persistencia/repositorio-de-movimientos-de-dinero";
import type { TxDeCaja } from "./contrato";
import { traducirErrores } from "./traducir";

/**
 * La restricción con que la base (0091 y 0114, `movimiento_de_dinero_validar_alta`) rechaza una devolución que no cabe en lo cobrado: la cerradura real (dos devoluciones a la vez que juntas
 * pasan lo cobrado: entra una). No está en el mapa de `traducirErrores` porque ese mapa es el de las tablas de configuración de caja y su prueba exige que cada nombre exista en ellas.
 */
const TOPE_DE_LA_BASE = "devolucion_supera_lo_cobrado";

/** Restricciones que forman parte del contrato de devolver (red de seguridad: antes decide el dominio y la base las repite). */
const RESTRICCIONES_ADMITIDAS = [
  "CLAVE_DE_IDEMPOTENCIA_INVALIDA",
  "IMPORTE_INVALIDO",
  "MOTIVO_INVALIDO",
] as const;

/** Las restricciones únicas con las que chocan dos pedidos con la misma clave a la vez: la del egreso y la del acto. Se pasan a `repetirSiOtroGano`. */
export const UNICAS_DE_LA_DEVOLUCION = [
  "movimiento_caja_clave_uk",
  "movimiento_de_dinero_clave_uk",
  "movimiento_de_dinero_movimiento_uk",
] as const;

/**
 * El tope y las demás restricciones de la base saltan al escribir y salen como error de persistencia de la TRANSACCIÓN, no de la función que escribe: quien la abre (los casos de uso de Caja o
 * el módulo que devuelve dentro de la suya) pasa el resultado por acá para que sea el error de negocio de siempre.
 */
export function traducirErroresDeDevolucion<T, E>(
  resultado: Resultado<T, E | ErrorDePersistencia>,
) {
  if (
    !resultado.ok &&
    esErrorDePersistencia(resultado.error) &&
    resultado.error.tipo === "Check" &&
    resultado.error.restriccion === TOPE_DE_LA_BASE
  ) {
    return err("DEVOLUCION_SUPERA_LO_COBRADO" as const);
  }
  return traducirErrores(resultado, RESTRICCIONES_ADMITIDAS);
}

/** El origen que se devuelve hoy: la cobranza de un ticket de ventas (`ORIGENES_DEVOLUBLES` es la lista cerrada, igual que la de la base). */
export const ORIGEN_DE_LA_COBRANZA = ORIGENES_DEVOLUBLES[0];

type ActoDeDevolucion = Readonly<{
  /** La caja abierta de donde sale la plata y la sucursal de esa caja (la sucursal sale de la caja, nunca de la pantalla). */
  cajaId: string;
  sucursalDeLaCaja: string;
  claveDelActo: string;
  huella: string;
  motivo: string;
  linea: LineaDeDevolucion;
  /** C10: ausente = una caja sin efectivo bloquea (p. ej. al anular un ticket cobrado). */
  confirmaciones?: readonly string[] | undefined;
  /** A qué se ata el acto: la cobranza de un ticket (0114) o un ingreso de dinero (0091). */
  devuelve: Pick<MovimientoDeDineroNuevo, "devuelveA"> &
    Partial<Pick<MovimientoDeDineroNuevo, "devuelveOrigen">>;
}>;

/**
 * La única escritura de un acto de devolución, para los dos orígenes: el egreso de caja (`registrarEgresoEnTx`: caja de la sucursal, sesión y jornada abiertas, medio y cuenta válidos, piso de
 * efectivo DEC-CAJ-103) y su acto en `movimiento_de_dinero` (la base bloquea lo devuelto y aplica el tope). No autoriza, no mira la idempotencia ni deja auditoría: eso es de quien llama.
 */
async function escribirActoDeDevolucionEnTx(
  tx: TxDeCaja,
  contexto: ContextoOperativo,
  persona: PersonaId,
  a: ActoDeDevolucion,
): Promise<
  Resultado<
    Readonly<{ movimientoDeDineroId: string; movimientoId: string; sesionId: string }>,
    ErrorAlEgresar
  >
> {
  const egreso = await registrarEgresoEnTx(tx, contexto, {
    cajaId: a.cajaId,
    sucursalId: a.sucursalDeLaCaja,
    origen: origenDeSalidaPorClave(a.claveDelActo),
    importe: importeAJson(a.linea.importe),
    motivo: a.motivo,
    medio: {
      medioDePagoId: a.linea.medioDePagoId,
      cuentaDeCobroId: a.linea.cuentaDeCobroId,
      tiposAdmitidos: MEDIOS_ADMITIDOS_POR_CATEGORIA.DEVOLUCION_DE_UN_COBRO,
    },
    confirmaciones: a.confirmaciones,
  });
  if (!egreso.ok) return egreso;
  // El egreso es de ESTE pedido (su clave sale de la del pedido): si ya existía sin acto, la base estaría rota (el acto y el egreso nacen juntos).
  if (egreso.valor.yaExistia) {
    throw new Error("invariante rota: un egreso de devolución sin su acto");
  }
  const movimientoDeDineroId = await tx.movimientosDeDinero.insertar({
    empresa: contexto.empresaId,
    sucursalId: sucursalId(a.sucursalDeLaCaja),
    sesionId: egreso.valor.sesionId,
    sentido: "SALIDA",
    importe: a.linea.importe,
    categoria: "DEVOLUCION_DE_UN_COBRO",
    concepto: null,
    motivo: a.motivo,
    terceroNombre: null,
    terceroPersonaId: null,
    referencia: null,
    ...a.devuelve,
    movimientoId: egreso.valor.movimientoId,
    claveDeIdempotencia: a.claveDelActo,
    huella: a.huella,
    registradoEn: contexto.ahora,
    registradoPor: persona,
  });
  return ok({
    movimientoDeDineroId,
    movimientoId: egreso.valor.movimientoId,
    sesionId: egreso.valor.sesionId,
  });
}

export type DevolucionDeIngresoParaEscribir = Readonly<{
  cajaId: string;
  sucursalDeLaCaja: string;
  ingresoId: string;
  claveDelActo: string;
  huella: string;
  motivo: string;
  linea: LineaDeDevolucion;
  confirmaciones?: readonly string[] | undefined;
}>;

/**
 * La escritura de la devolución de un ingreso: su acto con `devuelve_a` = el ingreso y la auditoría `INGRESO_DE_DINERO_DEVUELTO` (sin el nombre del tercero: se lee del ingreso, no se copia).
 * Sin autorizar ni mirar la idempotencia: eso es de quien llama, ANTES. Todo o nada.
 */
export async function escribirDevolucionDeIngresoEnTx(
  tx: TxDeCaja,
  contexto: ContextoOperativo,
  persona: PersonaId,
  d: DevolucionDeIngresoParaEscribir,
): Promise<
  Resultado<Readonly<{ movimientoDeDineroId: string; movimientoId: string }>, ErrorAlEgresar>
> {
  const acto = await escribirActoDeDevolucionEnTx(tx, contexto, persona, {
    ...d,
    devuelve: { devuelveA: d.ingresoId },
  });
  if (!acto.ok) return acto;
  const { movimientoDeDineroId, movimientoId, sesionId } = acto.valor;
  await dejarConstancia(tx, contexto, persona, {
    accion: "INGRESO_DE_DINERO_DEVUELTO",
    entidad: "movimiento_de_dinero",
    entidadId: movimientoDeDineroId,
    despues: {
      ingresoId: d.ingresoId,
      sesionId,
      medioDePagoId: d.linea.medioDePagoId,
      importe: importeATexto(d.linea.importe),
      motivo: d.motivo,
    },
  });
  return ok({ movimientoDeDineroId, movimientoId });
}

export type DevolucionParaEscribir = Readonly<{
  /** La caja abierta de donde sale la plata y la sucursal de esa caja (la sucursal sale de la caja, nunca de la pantalla). */
  cajaId: string;
  sucursalDeLaCaja: string;
  cobranzaId: string;
  /** La clave del pedido (la de «Devolver» o la de la anulación): de ella salen las claves de cada línea. */
  claveDelPedido: string;
  devolucionId: string;
  huella: string;
  motivo: string;
  /** Ya validadas por quien llama (forma y tope), EN ORDEN: la línea `n` lleva la clave `n`. */
  lineas: readonly LineaDeDevolucion[];
  total: Importe;
  confirmaciones?: readonly string[] | undefined;
}>;

export type DevolucionEscrita = Readonly<{
  actos: readonly Readonly<{ movimientoDeDineroId: string; movimientoId: string }>[];
}>;

/**
 * El cuerpo de una devolución de un cobro de ticket, una sola vez para todos los que la hacen («Devolver» y anular un ticket cobrado): por cada línea EN ORDEN, el egreso de caja
 * (`registrarEgresoEnTx`: caja de la sucursal, sesión y jornada abiertas, medio y cuenta válidos) y su acto en `movimiento_de_dinero`; después la auditoría `DEVOLUCION_REGISTRADA`
 * (sin nombres ni datos de tarjeta). Corre en la transacción de quien llama y NO autoriza ni mira la idempotencia: eso es de quien llama, ANTES de llegar acá. Todas las líneas
 * o ninguna: un error devuelto revierte la transacción entera.
 */
export async function escribirDevolucionEnTx(
  tx: TxDeCaja,
  contexto: ContextoOperativo,
  persona: PersonaId,
  d: DevolucionParaEscribir,
): Promise<Resultado<DevolucionEscrita, ErrorAlEgresar | "COBRO_CON_FACTURA_VINCULADA">> {
  // CCB-2 (DEC-CVC-029): con la cerradura de las sesiones tomada y ANTES de escribir nada, una cobranza con un cobro vinculado a un comprobante cargado no se devuelve.
  const sinVinculo = await exigirOrigenSinVinculo(tx, contexto, d.cajaId, {
    tipo: ORIGEN_DE_LA_COBRANZA,
    id: d.cobranzaId,
  });
  if (!sinVinculo.ok) return sinVinculo;
  const actos: { movimientoDeDineroId: string; movimientoId: string }[] = [];
  let orden = 1;
  for (const linea of d.lineas) {
    const acto = await escribirActoDeDevolucionEnTx(tx, contexto, persona, {
      cajaId: d.cajaId,
      sucursalDeLaCaja: d.sucursalDeLaCaja,
      claveDelActo: claveDeLinea(d.claveDelPedido, orden),
      huella: d.huella,
      motivo: d.motivo,
      linea,
      confirmaciones: d.confirmaciones,
      devuelve: {
        devuelveA: null,
        devuelveOrigen: {
          tipo: ORIGEN_DE_LA_COBRANZA,
          id: d.cobranzaId,
          devolucionId: d.devolucionId,
        },
      },
    });
    if (!acto.ok) return acto;
    const { movimientoDeDineroId, movimientoId } = acto.valor;
    actos.push({ movimientoDeDineroId, movimientoId });
    orden += 1;
  }
  const primero = actos[0];
  if (primero === undefined) return err("IMPORTE_INVALIDO");
  await dejarConstancia(tx, contexto, persona, {
    accion: "DEVOLUCION_REGISTRADA",
    entidad: "movimiento_de_dinero",
    entidadId: primero.movimientoDeDineroId,
    despues: {
      devolucionId: d.devolucionId,
      cobranzaId: d.cobranzaId,
      importeTotal: importeATexto(d.total),
      motivo: d.motivo,
      lineas: d.lineas.map((l) => ({
        medioDePagoId: l.medioDePagoId,
        importe: importeATexto(l.importe),
      })),
    },
  });
  return ok({ actos });
}
