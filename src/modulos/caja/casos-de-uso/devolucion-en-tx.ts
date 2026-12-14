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
import type { TxDeCaja } from "./contrato";

/** El origen que se devuelve hoy: la cobranza de un ticket de ventas (`ORIGENES_DEVOLUBLES` es la lista cerrada, igual que la de la base). */
export const ORIGEN_DE_LA_COBRANZA = ORIGENES_DEVOLUBLES[0];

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
  const { empresaId } = contexto;
  // CCB-2 (DEC-CVC-029): con la cerradura de las sesiones tomada y ANTES de escribir nada, una cobranza con un cobro vinculado a un comprobante cargado no se devuelve.
  const sinVinculo = await exigirOrigenSinVinculo(tx, contexto, d.cajaId, {
    tipo: ORIGEN_DE_LA_COBRANZA,
    id: d.cobranzaId,
  });
  if (!sinVinculo.ok) return sinVinculo;
  const actos: { movimientoDeDineroId: string; movimientoId: string }[] = [];
  let orden = 1;
  for (const linea of d.lineas) {
    const claveDeLaLinea = claveDeLinea(d.claveDelPedido, orden);
    const egreso = await registrarEgresoEnTx(tx, contexto, {
      cajaId: d.cajaId,
      sucursalId: d.sucursalDeLaCaja,
      origen: origenDeSalidaPorClave(claveDeLaLinea),
      importe: importeAJson(linea.importe),
      motivo: d.motivo,
      medio: {
        medioDePagoId: linea.medioDePagoId,
        cuentaDeCobroId: linea.cuentaDeCobroId,
        tiposAdmitidos: MEDIOS_ADMITIDOS_POR_CATEGORIA.DEVOLUCION_DE_UN_COBRO,
      },
    });
    if (!egreso.ok) return egreso;
    // El egreso es de ESTE pedido (su clave sale de la del pedido): si ya existía sin acto, la base estaría rota (el acto y el egreso nacen juntos).
    if (egreso.valor.yaExistia) {
      throw new Error("invariante rota: un egreso de devolución sin su acto");
    }
    const movimientoDeDineroId = await tx.movimientosDeDinero.insertar({
      empresa: empresaId,
      sucursalId: sucursalId(d.sucursalDeLaCaja),
      sesionId: egreso.valor.sesionId,
      sentido: "SALIDA",
      importe: linea.importe,
      categoria: "DEVOLUCION_DE_UN_COBRO",
      concepto: null,
      motivo: d.motivo,
      terceroNombre: null,
      terceroPersonaId: null,
      referencia: null,
      devuelveA: null,
      devuelveOrigen: {
        tipo: ORIGEN_DE_LA_COBRANZA,
        id: d.cobranzaId,
        devolucionId: d.devolucionId,
      },
      movimientoId: egreso.valor.movimientoId,
      claveDeIdempotencia: claveDeLaLinea,
      huella: d.huella,
      registradoEn: contexto.ahora,
      registradoPor: persona,
    });
    actos.push({ movimientoDeDineroId, movimientoId: egreso.valor.movimientoId });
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
