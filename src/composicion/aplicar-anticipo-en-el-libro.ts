import { importeATexto, importeCero, restar, sumar } from "../primitivas/dinero/importe";
import { ARS } from "../primitivas/dinero/moneda";
import {
  CLASE_DEL_PAGO_A_CUENTA,
  DETALLE_DE_LA_ANULACION_DEL_PAGO_A_CUENTA,
  ORIGEN_DEL_PAGO_A_CUENTA,
  claveDeLaAplicacion,
  claveDeLaDesaplicacion,
  claveDeLaImputacionDelPagoACuenta,
  claveDeLaAnulacionDeRetencion,
  ordenDeLaRetencion,
  repartirLaAplicacion,
  repartirLoDeshecho,
  type AsientoAbierto,
  type LibroDeProveedores,
} from "../modulos/compras/publico";
import {
  anularAsientoEnTx,
  creditosAbiertos,
  deshacerImputacionEnTx,
  imputarEnTx,
  type AsientoGuardado,
  type TxDeSaldos,
} from "../modulos/saldos_de_partes/publico";
import {
  asientosDelPago,
  cargoDelComprobante,
  centavos,
  codigoDelLibro,
  comoImporte,
  comoTxDeSaldos,
  hayAplicacionesPosteriores,
  unidadesDe,
} from "./libro-de-proveedores-apoyo";

/**
 * Aplicar y deshacer un saldo a favor del proveedor contra una factura o un gasto, y anular UNA retención (Compras CP-2a-2). Dentro de la transacción de Compras, que ya autorizó y ya bloqueó los comprobantes (por id
 * ascendente) ANTES de llamar acá. El saldo por centro de costo NO se corrige al aplicar (D3): el libro mueve solo la imputación.
 */
type Entrada<K extends keyof LibroDeProveedores> = Parameters<LibroDeProveedores[K]>[2];
type Salida<K extends keyof LibroDeProveedores> = ReturnType<LibroDeProveedores[K]>;

/** Los asientos del pago con lo que cada uno tiene abierto para aplicar (el crédito, el excedente y las retenciones; el asiento que pagó facturas no cuenta). */
async function abiertosDelPago(
  tx: TxDeSaldos,
  empresaId: Parameters<TxDeSaldos["asientos"]["porOrigen"]>[0],
  pagoId: string,
  retenciones: readonly number[],
): Promise<readonly Readonly<{ abierto: AsientoAbierto; asiento: AsientoGuardado }>[]> {
  const abiertos: { abierto: AsientoAbierto; asiento: AsientoGuardado }[] = [];
  for (const { orden, asiento } of await asientosDelPago(tx, empresaId, pagoId, retenciones)) {
    if (asiento.clase === CLASE_DEL_PAGO_A_CUENTA) continue;
    const estado = await tx.saldos.estadoDeAsiento(empresaId, asiento.id);
    if (estado === null || estado.anulado) continue;
    abiertos.push({
      abierto: { orden, disponible: unidadesDe(restar(estado.tope, estado.imputado)) },
      asiento,
    });
  }
  return abiertos;
}

export async function aplicarAnticipoEnElLibro(
  tx: Parameters<LibroDeProveedores["aplicarAnticipo"]>[0],
  contexto: Parameters<LibroDeProveedores["aplicarAnticipo"]>[1],
  entrada: Entrada<"aplicarAnticipo">,
): Salida<"aplicarAnticipo"> {
  const tx2 = comoTxDeSaldos(tx);
  const { empresaId } = contexto;
  const importe = centavos(entrada.importe);
  const cargo = await cargoDelComprobante(tx2, empresaId, entrada.comprobanteId);
  if (cargo === null) return { ok: false, error: "ASIENTO_DE_LA_FACTURA_NO_ENCONTRADO" };
  const asientos = await asientosDelPago(tx2, empresaId, entrada.pagoId, entrada.retenciones);
  if (asientos.length === 0) return { ok: false, error: "ASIENTO_DEL_PAGO_NO_ENCONTRADO" };
  // Repetición: si la clave ya hizo algo, es el mismo pedido (misma factura, mismo total) o una clave reutilizada.
  let previas = importeCero(ARS);
  let hayPrevias = false;
  let deOtraFactura = false;
  for (const { orden } of asientos) {
    for (const r of await tx2.imputaciones.porClave(
      empresaId,
      claveDeLaAplicacion(entrada.clave, orden),
    )) {
      hayPrevias = true;
      if (r.saldadoId !== cargo.id) deOtraFactura = true;
      previas = sumar(previas, r.importe);
    }
  }
  if (hayPrevias) {
    return deOtraFactura || unidadesDe(previas) !== importe
      ? { ok: false, error: "CLAVE_REUTILIZADA" }
      : { ok: true, valor: { yaExistia: true } };
  }
  if (entrada.soloRepeticion === true) return { ok: true, valor: { yaExistia: false } };
  const estadoDelCargo = await tx2.saldos.estadoDeAsiento(empresaId, cargo.id);
  const pendienteDelCargo =
    estadoDelCargo === null || estadoDelCargo.anulado
      ? 0n
      : unidadesDe(restar(estadoDelCargo.tope, estadoDelCargo.imputado));
  const abiertos = await abiertosDelPago(tx2, empresaId, entrada.pagoId, entrada.retenciones);
  const tramos = repartirLaAplicacion({
    importe,
    asientos: abiertos.map((a) => a.abierto),
    pendienteDelCargo,
  });
  if (!tramos.ok) return { ok: false, error: tramos.error };
  for (const tramo of tramos.valor) {
    const asiento = abiertos.find((a) => a.abierto.orden === tramo.orden)?.asiento;
    if (asiento === undefined) throw new Error("la aplicación apunta a un asiento que no se leyó");
    const r = await imputarEnTx(tx2, contexto, {
      saldanteId: asiento.id,
      repartos: [{ saldadoId: cargo.id, importe: comoImporte(tramo.importe) }],
      clave: claveDeLaAplicacion(entrada.clave, tramo.orden),
    });
    if (!r.ok) return { ok: false, error: codigoDelLibro(r.error) };
  }
  return { ok: true, valor: { yaExistia: false } };
}

/**
 * Lo APLICADO (no lo que el pago imputó al pagarse) de un asiento del pago contra un cargo: lo imputado vigente menos lo propio del pago. Una sola cuenta para deshacer (que toma de esto) y para la lectura de lo aplicado a un
 * comprobante (que lo muestra): no pueden diferir. En centavos enteros; cero si el asiento no tiene nada imputado contra el cargo.
 */
async function aplicadoDelAsiento(
  tx: TxDeSaldos,
  empresaId: Parameters<TxDeSaldos["asientos"]["porOrigen"]>[0],
  pagoId: string,
  orden: number,
  asiento: AsientoGuardado,
  cargoId: AsientoGuardado["id"],
): Promise<bigint> {
  const par = (await tx.imputaciones.paresVigentesDe(empresaId, asiento.id)).find(
    (p) => p.saldanteId === asiento.id && p.saldadoId === cargoId,
  );
  if (par === undefined) return 0n;
  const propio = (
    await tx.imputaciones.porClave(empresaId, claveDeLaImputacionDelPagoACuenta(pagoId, orden))
  )
    .filter((p) => p.saldadoId === cargoId)
    .reduce((suma, p) => sumar(suma, p.importe), importeCero(ARS));
  return unidadesDe(par.importe) - unidadesDe(propio);
}

export async function deshacerAplicacionEnElLibro(
  tx: Parameters<LibroDeProveedores["deshacerAplicacion"]>[0],
  contexto: Parameters<LibroDeProveedores["deshacerAplicacion"]>[1],
  entrada: Entrada<"deshacerAplicacion">,
): Salida<"deshacerAplicacion"> {
  const tx2 = comoTxDeSaldos(tx);
  const { empresaId } = contexto;
  const cargo = await cargoDelComprobante(tx2, empresaId, entrada.comprobanteId);
  if (cargo === null) return { ok: false, error: "ASIENTO_DE_LA_FACTURA_NO_ENCONTRADO" };
  const asientos = await asientosDelPago(tx2, empresaId, entrada.pagoId, entrada.retenciones);
  if (asientos.length === 0) return { ok: false, error: "ASIENTO_DEL_PAGO_NO_ENCONTRADO" };
  const pedido = entrada.importe === null ? null : centavos(entrada.importe);
  let previas = importeCero(ARS);
  let hayPrevias = false;
  let deOtraFactura = false;
  for (const { orden } of asientos) {
    for (const r of await tx2.imputaciones.porClave(
      empresaId,
      claveDeLaDesaplicacion(entrada.clave, orden),
    )) {
      hayPrevias = true;
      if (r.saldadoId !== cargo.id) deOtraFactura = true;
      previas = sumar(previas, r.importe);
    }
  }
  if (hayPrevias) {
    // Lo deshecho está con signo negativo.
    return deOtraFactura || (pedido !== null && unidadesDe(previas) !== -pedido)
      ? { ok: false, error: "CLAVE_REUTILIZADA" }
      : { ok: true, valor: { yaExistia: true } };
  }
  if (entrada.soloRepeticion === true) return { ok: true, valor: { yaExistia: false } };
  // Lo APLICADO (no lo que el pago imputó al pagarse) de cada asiento contra este cargo.
  const aplicados: { abierto: AsientoAbierto; asiento: AsientoGuardado }[] = [];
  for (const { orden, asiento } of asientos) {
    const aplicado = await aplicadoDelAsiento(
      tx2,
      empresaId,
      entrada.pagoId,
      orden,
      asiento,
      cargo.id,
    );
    if (aplicado > 0n) aplicados.push({ abierto: { orden, disponible: aplicado }, asiento });
  }
  const tramos = repartirLoDeshecho({
    importe: pedido,
    aplicados: aplicados.map((a) => a.abierto),
  });
  if (!tramos.ok) return { ok: false, error: tramos.error };
  for (const tramo of tramos.valor) {
    const asiento = aplicados.find((a) => a.abierto.orden === tramo.orden)?.asiento;
    if (asiento === undefined) throw new Error("lo deshecho apunta a un asiento que no se leyó");
    const r = await deshacerImputacionEnTx(tx2, contexto, {
      saldanteId: asiento.id,
      saldadoId: cargo.id,
      importe: comoImporte(tramo.importe),
      clave: claveDeLaDesaplicacion(entrada.clave, tramo.orden),
    });
    if (!r.ok) return { ok: false, error: codigoDelLibro(r.error) };
  }
  return { ok: true, valor: { yaExistia: false } };
}

export async function anularRetencionEnElLibro(
  tx: Parameters<LibroDeProveedores["anularRetencionDelPago"]>[0],
  contexto: Parameters<LibroDeProveedores["anularRetencionDelPago"]>[1],
  entrada: Entrada<"anularRetencionDelPago">,
): Salida<"anularRetencionDelPago"> {
  const tx2 = comoTxDeSaldos(tx);
  const { empresaId } = contexto;
  const orden = ordenDeLaRetencion(entrada.numero);
  const asiento = await tx2.asientos.porOrigen(
    empresaId,
    ORIGEN_DEL_PAGO_A_CUENTA,
    entrada.pagoId,
    orden,
  );
  if (asiento === null) return { ok: false, error: "ASIENTO_DEL_PAGO_NO_ENCONTRADO" };
  const clave = claveDeLaAnulacionDeRetencion(entrada.clave, entrada.numero);
  // Repetición: si la clave ya anuló ESTE asiento es el mismo pedido (aunque el estado haya cambiado desde entonces); si anuló otro, la clave está reutilizada.
  const previo = await tx2.asientos.porClave(empresaId, clave);
  if (previo !== null) {
    return previo.anulaA === asiento.id
      ? { ok: true, valor: { yaExistia: true } }
      : { ok: false, error: "CLAVE_REUTILIZADA" };
  }
  if (entrada.soloRepeticion === true) return { ok: true, valor: { yaExistia: false } };
  if (await hayAplicacionesPosteriores(tx2, empresaId, entrada.pagoId, orden, asiento)) {
    return { ok: false, error: "ANTICIPO_APLICADO" };
  }
  // Anular el asiento deshace antes lo que había imputado: la deuda de las facturas sube por ese importe.
  const espejo = await anularAsientoEnTx(tx2, contexto, {
    asientoId: asiento.id,
    detalle: DETALLE_DE_LA_ANULACION_DEL_PAGO_A_CUENTA,
    clave,
  });
  return espejo.ok
    ? { ok: true, valor: { yaExistia: false } }
    : { ok: false, error: codigoDelLibro(espejo.error) };
}

/** El excedente original de un pago: lo no imputado AL PAGAR de sus asientos de crédito y de retención (lo del asiento que pagó facturas no cuenta). */
export async function excedenteDelPagoEnElLibro(
  tx: Parameters<LibroDeProveedores["excedenteDelPagoACuenta"]>[0],
  contexto: Parameters<LibroDeProveedores["excedenteDelPagoACuenta"]>[1],
  entrada: Entrada<"excedenteDelPagoACuenta">,
): Salida<"excedenteDelPagoACuenta"> {
  const tx2 = comoTxDeSaldos(tx);
  const { empresaId } = contexto;
  let total = 0n;
  for (const { orden, asiento } of await asientosDelPago(
    tx2,
    empresaId,
    entrada.pagoId,
    entrada.retenciones,
  )) {
    if (asiento.clase === CLASE_DEL_PAGO_A_CUENTA) continue;
    const alPagar = (
      await tx2.imputaciones.porClave(
        empresaId,
        claveDeLaImputacionDelPagoACuenta(entrada.pagoId, orden),
      )
    ).reduce((suma, i) => suma + unidadesDe(i.importe), 0n);
    // El asiento original lleva el signo de su clase (negativo): su magnitud menos lo imputado al pagar.
    total += -unidadesDe(asiento.importe) - alPagar;
  }
  return { ok: true, valor: importeATexto(comoImporte(total)) };
}

export async function creditosAbiertosEnElLibro(
  tx: Parameters<LibroDeProveedores["creditosAbiertosDelProveedor"]>[0],
  contexto: Parameters<LibroDeProveedores["creditosAbiertosDelProveedor"]>[1],
  entrada: Entrada<"creditosAbiertosDelProveedor">,
): Salida<"creditosAbiertosDelProveedor"> {
  const tx2 = comoTxDeSaldos(tx);
  const filas: {
    pagoId: string;
    orden: number;
    clase: string;
    importe: string;
    aplicado: string;
    pendiente: string;
  }[] = [];
  for (const c of await creditosAbiertos(tx2, contexto, entrada.proveedorId, "A_PAGAR")) {
    const asiento = await tx2.asientos.obtener(contexto.empresaId, c.asientoId);
    if (asiento === null || asiento.origenTipo !== ORIGEN_DEL_PAGO_A_CUENTA) continue;
    filas.push({
      pagoId: asiento.origenId,
      orden: asiento.origenOrden,
      clase: c.clase,
      importe: importeATexto(c.tope),
      aplicado: importeATexto(c.imputado),
      pendiente: importeATexto(c.pendiente),
    });
  }
  return { ok: true, valor: filas };
}

/**
 * Lo aplicado de cada pago a cuenta contra UN comprobante (lectura): para mostrar «Aplicada» en su detalle y ofrecer «Deshacer aplicación». Sin cargo en el libro (una factura anterior al libro), nada. Solo los pagos que se piden
 * (el caso de uso de la consulta los saca del proveedor del comprobante y de la empresa del contexto). En centavos exactos; lo que no tiene nada aplicado no sale.
 */
export async function aplicacionesAlComprobanteEnElLibro(
  tx: Parameters<LibroDeProveedores["aplicacionesAlComprobante"]>[0],
  contexto: Parameters<LibroDeProveedores["aplicacionesAlComprobante"]>[1],
  entrada: Entrada<"aplicacionesAlComprobante">,
): Salida<"aplicacionesAlComprobante"> {
  const tx2 = comoTxDeSaldos(tx);
  const { empresaId } = contexto;
  const cargo = await cargoDelComprobante(tx2, empresaId, entrada.comprobanteId);
  if (cargo === null) return { ok: true, valor: [] };
  const filas: { pagoId: string; aplicado: string }[] = [];
  for (const p of entrada.pagos) {
    let aplicado = 0n;
    for (const { orden, asiento } of await asientosDelPago(
      tx2,
      empresaId,
      p.pagoId,
      p.retenciones,
    )) {
      aplicado += await aplicadoDelAsiento(tx2, empresaId, p.pagoId, orden, asiento, cargo.id);
    }
    if (aplicado > 0n)
      filas.push({ pagoId: p.pagoId, aplicado: importeATexto(comoImporte(aplicado)) });
  }
  return { ok: true, valor: filas };
}
