import type { ContextoOperativo } from "../../../contexto/contexto";
import { importeAJson, importeATexto, type Importe } from "../../../primitivas/dinero/importe";
import { sucursalId } from "../../../primitivas/identificadores/marca";
import type { PersonaId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { claveDeLinea, ORIGENES_DEVOLUBLES, type LineaDeDevolucion } from "../dominio/devolucion";
import { MEDIOS_ADMITIDOS_POR_CATEGORIA } from "../dominio/movimiento-de-dinero";
import type { ErrorAlEgresar } from "../egreso/contrato";
import { origenDeSalidaPorClave, registrarEgresoEnTx } from "../egreso/egreso-por-origen";
import { dejarConstancia } from "./comun";
import { exigirOrigenSinVinculo } from "./cobranza-sin-vinculo";
import type { MovimientoDeDineroNuevo } from "../persistencia/repositorio-de-movimientos-de-dinero";
import type { TxDeCaja } from "./contrato";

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
