import type { ContextoOperativo } from "../../../contexto/contexto";
import { sucursalId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { textoDeImporte } from "../dominio/decimal";
import { decidirPorHuella } from "../dominio/huella";
import type { LineaDePago } from "../dominio/pago";
import type { ImputacionPedida, huellaDelPagoACuenta } from "../dominio/pago-a-cuenta";
import { exigirAlcanceDeSucursal } from "./comun";
import type { DependenciasDeCompras, TxDeCompras } from "./contrato";
import type { ErrorDeCompras } from "./errores";

import {
  anotarRespuestasDelPagoACuenta,
  type RespuestaSobreUnPedido,
} from "./pregunta-del-pedido-a-cuenta";

type R<S> = Resultado<S, ErrorDeCompras>;

/** Lo que paga la línea en efectivo (la única que mueve la caja). */
const efectivo = (lineas: readonly LineaDePago[]): string =>
  lineas.find((l) => l.medio === "EFECTIVO")?.importe ?? "0.00";

export type SalidaDeUnPagoACuenta = Readonly<{
  pagoId: string;
  yaExistia: boolean;
  /** Lo que quedó como saldo a favor del proveedor (texto decimal en pesos): al repetir el pedido, el mismo de la primera vez. */
  excedente: string;
}>;

/**
 * El alcance que hace falta para operar un pago a cuenta es el de sus CENTROS DE COSTO (lo que dejó asentado en el libro): una sucursal por cada centro y, si alguno es «sin sucursal», todas. Un pago sin facturas
 * imputadas, un anticipo sin sucursales y un saldo a favor sin centro quedan, entonces, solo para quien tiene alcance sobre TODAS (D3). Falla cerrado.
 */
export async function exigirAlcanceDeLosCentros(
  tx: TxDeCompras,
  contexto: ContextoOperativo,
  centros: readonly (string | null)[],
): Promise<Resultado<null, "SUCURSAL_FUERA_DE_ALCANCE">> {
  const alcance = await tx.autorizacion.sucursalesDelActor(contexto);
  if (alcance === "TODAS") return ok(null);
  if (centros.length === 0 || centros.includes(null)) return err("SUCURSAL_FUERA_DE_ALCANCE");
  for (const centro of centros) {
    if (centro === null) continue;
    const dentro = await exigirAlcanceDeSucursal(tx, contexto, sucursalId(centro));
    if (!dentro.ok) return dentro;
  }
  return ok(null);
}

export type Comun = Readonly<{
  clave: string;
  proveedorId: string;
  moneda?: string;
}>;

/** Lo que tienen en común el pago a cuenta y el anticipo, ya leído y validado fuera de la transacción. */
export type Leido = Readonly<{
  fechaDePago: string;
  medios: readonly LineaDePago[];
  transferido: bigint;
  retenciones: Parameters<typeof huellaDelPagoACuenta>[1]["retenciones"];
  salida: Readonly<{ cajaId: string; motivo: string }> | null;
  confirmaciones?: readonly string[] | undefined;
}>;

/**
 * Lo que hacen igual el pago a cuenta y el anticipo DENTRO de la transacción, ya autorizado: el proveedor, la repetición por clave, la cabecera con sus medios y retenciones, la salida de caja por lo efectivo, el asiento en
 * el libro y la auditoría. Los comprobantes que hubiera que imputar ya vienen bloqueados (por id ascendente) por quien llama: el pago se inserta DESPUÉS y el libro toma la parte del proveedor al final (orden de bloqueo único,
 * ver `cargo-de-la-factura.ts`).
 */
export async function escribirElPago(
  tx: TxDeCompras,
  contexto: ContextoOperativo,
  dependencias: DependenciasDeCompras,
  datos: Readonly<{
    clave: string;
    huella: string;
    tipo: "PAGO" | "ANTICIPO";
    proveedorId: string;
    leido: Leido;
    imputaciones: readonly ImputacionPedida[] | null;
    comprobantesBloqueados: readonly string[];
    sucursalIds: readonly string[];
    porcentajes: readonly Readonly<{ sucursalId: string | null; porcentaje: string }>[] | null;
    accion: "PAGO_A_CUENTA_DECLARADO" | "ANTICIPO_REGISTRADO";
    /** El proveedor está desactivado: solo se paga lo que se debe, sin dejar saldo a favor. */
    soloLoQueSeDebe?: boolean;
    /** Solo el pago a cuenta: el pedido activo de cada factura candidata y lo contestado. */
    pedidos?: ReadonlyMap<string, string>;
    respuestas?: readonly RespuestaSobreUnPedido[];
  }>,
): Promise<R<SalidaDeUnPagoACuenta>> {
  const { empresaId } = contexto;
  const persona = contexto.personaId;
  if (persona === null) return err("SIN_PERMISO");
  const { leido } = datos;
  const pagoId = await tx.pagosACuentaDeProveedor.insertar(empresaId, {
    proveedorId: datos.proveedorId,
    tipo: datos.tipo,
    fechaDePago: leido.fechaDePago,
    importe: textoDeImporte(leido.transferido),
    medios: leido.medios,
    cajaId: leido.salida?.cajaId ?? null,
    motivoDeCaja: leido.salida?.motivo ?? null,
    clave: datos.clave,
    huella: datos.huella,
    retenciones: leido.retenciones,
    registradoPor: persona,
  });
  if (pagoId === undefined) {
    // Chocó con la clave: otro pedido igual ganó la carrera. Se decide como la repetición (misma huella: lo hecho; otra: clave reutilizada).
    const ganador = await tx.pagosACuentaDeProveedor.porClave(empresaId, datos.clave);
    if (ganador === null)
      throw new Error("el pago chocó con una restricción única que no es la clave");
    if (decidirPorHuella(ganador.huella, datos.huella) !== "REPETIDA")
      return err("CLAVE_REUTILIZADA");
    const alcance = await alcanceDelPagoExistente(tx, contexto, dependencias, ganador.id);
    if (!alcance.ok) return alcance;
    return ok({
      pagoId: ganador.id,
      yaExistia: true,
      excedente: await excedenteOriginal(tx, contexto, dependencias, ganador.id),
    });
  }
  if (leido.salida !== null) {
    // La plata de la línea en efectivo (no la del total ni las retenciones) sale de una caja abierta de una sucursal dentro del alcance de quien paga (el puerto de caja lo comprueba con la sucursal de la propia caja).
    const egreso = await dependencias.egresoDeCaja.registrar(tx, contexto, {
      cajaId: leido.salida.cajaId,
      sucursalId: null,
      pagoId,
      importe: efectivo(leido.medios),
      motivo: leido.salida.motivo,
      confirmaciones: leido.confirmaciones,
    });
    if (!egreso.ok) return err(egreso.error);
  }
  const enElLibro = await dependencias.libroDeProveedores.registrarPagoACuenta(tx, contexto, {
    pagoId,
    proveedorId: datos.proveedorId,
    tipo: datos.tipo,
    transferido: textoDeImporte(leido.transferido),
    retenciones: leido.retenciones.map((r) => r.importe),
    imputaciones: datos.imputaciones,
    comprobantesBloqueados: datos.comprobantesBloqueados,
    sucursalIds: datos.sucursalIds,
    porcentajes: datos.porcentajes,
    hechoEn: contexto.ahora,
  });
  if (!enElLibro.ok) return err(enElLibro.error);
  // Al error, la transacción se deshace entera: no queda ni el pago ni la salida de caja.
  if (datos.soloLoQueSeDebe === true && /[1-9]/.test(enElLibro.valor.excedente)) {
    return err("PROVEEDOR_NO_ENCONTRADO");
  }
  if (datos.pedidos !== undefined) {
    const anotadas = await anotarRespuestasDelPagoACuenta(tx, empresaId, {
      pagoId,
      por: persona,
      imputado: enElLibro.valor.imputado,
      pedidos: datos.pedidos,
      respuestas: datos.respuestas ?? [],
    });
    if (!anotadas.ok) return anotadas;
  }
  // El alcance sobre lo que quedó asentado (sus centros de costo): un pago que no imputó a ninguna factura, o un saldo sin sucursal, es de quien alcanza TODAS.
  const centros = await dependencias.libroDeProveedores.centrosDeCostoDelPagoACuenta(tx, contexto, {
    pagoId,
    retenciones: leido.retenciones.map((_, i) => i + 1),
  });
  if (!centros.ok) return err(centros.error);
  const alcance = await exigirAlcanceDeLosCentros(tx, contexto, centros.valor);
  if (!alcance.ok) return alcance;
  await tx.auditoria.registrar({
    empresaId,
    actorPersonaId: persona,
    accion: datos.accion,
    entidad: "pago_a_proveedor",
    entidadId: pagoId,
    despues: {
      proveedorId: datos.proveedorId,
      tipo: datos.tipo,
      fechaDePago: leido.fechaDePago,
      transferido: textoDeImporte(leido.transferido),
      medios: leido.medios,
      retenciones: leido.retenciones.map((r) => ({ tipo: r.tipo, importe: r.importe })),
      imputado: enElLibro.valor.imputado,
      excedente: enElLibro.valor.excedente,
      salidaDeCajaId: leido.salida?.cajaId ?? null,
    },
  });
  return ok({ pagoId, yaExistia: false, excedente: enElLibro.valor.excedente });
}

/**
 * La repetición por clave antes de escribir: misma clave y mismo pedido devuelve lo hecho (con el mismo `excedente` de la primera vez) sin escribir ni auditar, aunque el estado haya cambiado desde entonces (pago anulado,
 * proveedor dado de baja, saldo ya aplicado); misma clave y otro pedido, `CLAVE_REUTILIZADA`.
 */
export async function repeticion(
  tx: TxDeCompras,
  contexto: ContextoOperativo,
  dependencias: DependenciasDeCompras,
  clave: string,
  huella: string,
): Promise<R<SalidaDeUnPagoACuenta> | null> {
  const previa = await tx.pagosACuentaDeProveedor.porClave(contexto.empresaId, clave);
  if (previa === null) return null;
  if (decidirPorHuella(previa.huella, huella) !== "REPETIDA") return err("CLAVE_REUTILIZADA");
  // Lo hecho se devuelve solo a quien alcanza lo que el pago tocó (el excedente es un dato de dinero).
  const alcance = await alcanceDelPagoExistente(tx, contexto, dependencias, previa.id);
  if (!alcance.ok) return alcance;
  return ok({
    pagoId: previa.id,
    yaExistia: true,
    excedente: await excedenteOriginal(tx, contexto, dependencias, previa.id),
  });
}

/** El alcance de quien repite sobre los centros de costo de un pago ya hecho: sin él no se devuelve nada de lo hecho. */
export async function alcanceDelPagoExistente(
  tx: TxDeCompras,
  contexto: ContextoOperativo,
  dependencias: DependenciasDeCompras,
  pagoId: string,
): Promise<Resultado<null, ErrorDeCompras>> {
  const retenciones = (
    await tx.pagosACuentaDeProveedor.retencionesDe(contexto.empresaId, pagoId)
  ).map((r) => r.numero);
  const centros = await dependencias.libroDeProveedores.centrosDeCostoDelPagoACuenta(tx, contexto, {
    pagoId,
    retenciones,
  });
  if (!centros.ok) return err(centros.error);
  return exigirAlcanceDeLosCentros(tx, contexto, centros.valor);
}

/** El excedente de un pago ya hecho, igual al que devolvió la primera vez. */
async function excedenteOriginal(
  tx: TxDeCompras,
  contexto: ContextoOperativo,
  dependencias: DependenciasDeCompras,
  pagoId: string,
): Promise<string> {
  const retenciones = (
    await tx.pagosACuentaDeProveedor.retencionesDe(contexto.empresaId, pagoId)
  ).map((r) => r.numero);
  const excedente = await dependencias.libroDeProveedores.excedenteDelPagoACuenta(tx, contexto, {
    pagoId,
    retenciones,
  });
  if (!excedente.ok) throw new Error(`no se pudo leer el excedente del pago ${pagoId}`);
  return excedente.valor;
}
