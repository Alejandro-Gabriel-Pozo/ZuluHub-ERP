import {
  importeCero,
  importeDesdeTexto,
  restar,
  sumar,
  type Importe,
} from "../primitivas/dinero/importe";
import { ARS } from "../primitivas/dinero/moneda";
import {
  ORDEN_DEL_EXCEDENTE,
  ORDEN_DEL_PAGO_A_CUENTA,
  ORIGEN_DE_LA_NOTA,
  ORIGEN_DEL_CARGO_DE_FACTURA,
  ORIGEN_DEL_PAGO_A_CUENTA,
  claveDeLaImputacionDelPagoACuenta,
  ordenDeLaRetencion,
  type CodigoDelLibroDeProveedores,
  type LibroDeProveedores,
  type TxDeCompras,
  type TxDeConsultasDeCompras,
} from "../modulos/compras/publico";
import {
  distribuirPorCentroDeCosto,
  type AsientoGuardado,
  type CentroDeCosto,
  type ErrorDelLibro,
  type Reparto,
  type TxDeSaldos,
} from "../modulos/saldos_de_partes/publico";

/**
 * El puerto del libro de saldos para compras (L1): compras declara `LibroDeProveedores` y esta composición lo implementa con `saldos_de_partes`, que compras no puede importar. La transacción de compras es,
 * en la aplicación, la compuesta (`TxDeApp`), que además trae los repositorios del libro sobre la MISMA conexión: por eso la factura y su asiento son una sola transacción. Si por un defecto de armado no los
 * trae, se aborta antes de escribir. El libro no autoriza (el guard es el de la acción de compras). Los errores del libro salen como `LIBRO_DE_SALDOS_RECHAZADO`, salvo la clave reutilizada.
 */
const PIEZAS_DEL_LIBRO = ["asientos", "imputaciones", "saldos", "auditoria"] as const;

export function comoTxDeSaldos(tx: TxDeCompras | TxDeConsultasDeCompras): TxDeSaldos {
  for (const pieza of PIEZAS_DEL_LIBRO) {
    if (!Object.hasOwn(tx, pieza)) {
      throw new Error(`la transacción de compras no trae la pieza del libro «${pieza}»`);
    }
  }
  return tx as unknown as TxDeSaldos;
}

export const codigoDelLibro = (error: ErrorDelLibro): CodigoDelLibroDeProveedores =>
  error === "CLAVE_REUTILIZADA" ? "CLAVE_REUTILIZADA" : "LIBRO_DE_SALDOS_RECHAZADO";

export const unidadesDe = (importe: Importe): bigint => importe.unidades;
export type ResultadoDelLibro = Awaited<ReturnType<LibroDeProveedores["registrarPago"]>>;

/**
 * Cómo se reparte entre sucursales (centros de costo) lo que se aplica contra un cargo, y cuánto de eso se puede IMPUTAR. Lo pendiente de cada centro es el reparto del cargo menos el de lo ya aplicado contra él (notas
 * y pagos vigentes). Si lo que se aplica es EXACTAMENTE todo lo pendiente, el reparto es el pendiente (a un centavo: el último pago salda cada centro); si es otra cantidad, se prorratea sobre lo pendiente (el mayor
 * resto al primero). Lo imputable es el importe hasta lo pendiente del cargo: lo que sobra NO se imputa y queda como saldo a favor de la empresa (L3a: un pago después de una nota de crédito, o una nota después del pago).
 */
export async function repartoContraElCargo(
  tx: TxDeSaldos,
  empresaId: string,
  cargo: AsientoGuardado,
  importe: Importe,
): Promise<Readonly<{ reparto: Reparto[]; imputable: Importe }>> {
  const moneda = importe.moneda;
  const cero = importeCero(moneda);
  const pendientes = new Map<CentroDeCosto, Importe>();
  for (const r of await tx.asientos.distribucionDe(empresaId as never, cargo.id)) {
    pendientes.set(r.centroDeCosto, sumar(pendientes.get(r.centroDeCosto) ?? cero, r.importe));
  }
  const pares = await tx.imputaciones.paresVigentesDe(empresaId as never, cargo.id);
  for (const saldanteId of new Set(pares.map((p) => p.saldanteId))) {
    // La distribución de lo ya aplicado está con su signo (resta): se suma tal cual.
    for (const r of await tx.asientos.distribucionDe(empresaId as never, saldanteId)) {
      pendientes.set(r.centroDeCosto, sumar(pendientes.get(r.centroDeCosto) ?? cero, r.importe));
    }
  }
  const estado = await tx.saldos.estadoDeAsiento(empresaId as never, cargo.id);
  const pendienteDelCargo = estado === null ? cero : restar(estado.tope, estado.imputado);
  const imputable =
    unidadesDe(importe) < unidadesDe(pendienteDelCargo) ? importe : pendienteDelCargo;
  const positivos = [...pendientes.entries()].filter(([, v]) => unidadesDe(v) > 0n);
  const totalPendiente = positivos.reduce((a, [, v]) => sumar(a, v), cero);
  if (unidadesDe(importe) === unidadesDe(totalPendiente) && positivos.length > 0) {
    return {
      reparto: positivos.map(([centroDeCosto, v]) => ({ centroDeCosto, importe: v })),
      imputable,
    };
  }
  const prorrateo = distribuirPorCentroDeCosto({
    importe,
    imputaciones: [],
    pendientePorCentro: positivos.map(([centroDeCosto, v]) => ({ centroDeCosto, pendiente: v })),
  });
  if (!prorrateo.ok) throw new Error(`el reparto contra el cargo no es válido: ${prorrateo.error}`);
  return { reparto: prorrateo.valor, imputable };
}

export const ORIGENES_DE_CARGO = [ORIGEN_DEL_CARGO_DE_FACTURA, ORIGEN_DE_LA_NOTA] as const;

/** El cargo de un comprobante: el de su factura o, si es una nota de débito (que se paga como comprobante propio), su asiento de nota. `null` si no tiene (anterior al libro). */
export async function cargoDelComprobante(
  tx: TxDeSaldos,
  empresaId: Parameters<TxDeSaldos["asientos"]["porOrigen"]>[0],
  comprobanteId: string,
): Promise<AsientoGuardado | null> {
  for (const origen of ORIGENES_DE_CARGO) {
    const cargo = await tx.asientos.porOrigen(empresaId, origen, comprobanteId, 1);
    if (cargo !== null) return cargo;
  }
  return null;
}

export const centavos = (texto: string): bigint => unidadesDe(importeDesdeTexto(ARS, texto));
export const comoImporte = (unidades: bigint): Importe =>
  importeDesdeTexto(ARS, `${unidades / 100n}.${String(unidades % 100n).padStart(2, "0")}`);

/** Los asientos de un pago a cuenta (los que existen: el del pago y el del excedente pueden faltar), con su orden. */
export async function asientosDelPago(
  tx: TxDeSaldos,
  empresaId: Parameters<TxDeSaldos["asientos"]["porOrigen"]>[0],
  pagoId: string,
  retenciones: readonly number[],
  conPrincipales = true,
): Promise<readonly Readonly<{ orden: number; asiento: AsientoGuardado }>[]> {
  const ordenes = [
    ...(conPrincipales ? [ORDEN_DEL_PAGO_A_CUENTA, ORDEN_DEL_EXCEDENTE] : []),
    ...retenciones.map(ordenDeLaRetencion),
  ];
  const encontrados: { orden: number; asiento: AsientoGuardado }[] = [];
  for (const orden of ordenes) {
    const asiento = await tx.asientos.porOrigen(empresaId, ORIGEN_DEL_PAGO_A_CUENTA, pagoId, orden);
    if (asiento !== null) encontrados.push({ orden, asiento });
  }
  return encontrados;
}

/**
 * ¿Algo imputado contra el asiento `orden` del pago NO es de cuando se pagó? Lo que el pago imputó al pagarse está bajo su clave de imputación; cualquier otra cosa (un saldo a favor aplicado después a otra factura) es una
 * aplicación posterior y hay que deshacerla antes de anular. Una regla, un lugar: la usan anular el pago y anular una retención.
 */
export async function hayAplicacionesPosteriores(
  tx: TxDeSaldos,
  empresaId: Parameters<TxDeSaldos["asientos"]["porOrigen"]>[0],
  pagoId: string,
  orden: number,
  asiento: AsientoGuardado,
): Promise<boolean> {
  const propias = await tx.imputaciones.porClave(
    empresaId,
    claveDeLaImputacionDelPagoACuenta(pagoId, orden),
  );
  for (const par of await tx.imputaciones.paresVigentesDe(empresaId, asiento.id)) {
    if (par.saldanteId !== asiento.id) continue;
    const propio = propias
      .filter((p) => p.saldadoId === par.saldadoId)
      .reduce((suma, p) => sumar(suma, p.importe), importeCero(ARS));
    if (unidadesDe(par.importe) > unidadesDe(propio)) return true;
  }
  return false;
}
