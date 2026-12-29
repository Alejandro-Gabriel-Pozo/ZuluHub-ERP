import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { Transacciones } from "../../../puertos/transacciones";
import type { Trabajos } from "../../../puertos/trabajos";
import { situacionDeLaLinea } from "../dominio/aviso-de-cambio";
import { leerImporte, textoDeImporte } from "../dominio/decimal";
import type { DependenciasDeCompras, TxDeCompras } from "./contrato";
import type { LibroDelEnvioDelPedido } from "./descarte-del-envio-del-pedido";

/**
 * EL REPASO QUE DESCUBRE FACTURAS CAMBIADAS en pedidos ya enviados (dueño, 25/12/2026). Compara lo pedido con lo de hoy (anulada, nota de crédito, pagada con un pago que no es el del pedido), así
 * cubre todos los caminos sin tocar ninguno. Cada cambio se avisa UNA vez (la base lo exige) y el aviso SIEMPRE sale; si Administración ya había respondido ese pedido con un archivo,
 * queda además la alerta (dueño, 25/12/2026, DEC-COM-254). Corre con el contexto de sistema de UNA empresa.
 */
export const TRABAJO_AVISAR_CAMBIO_DE_FACTURA = "avisar_cambio_de_factura";
export const claveDelAviso = (avisoId: string, intento: number): string =>
  `compras.${TRABAJO_AVISAR_CAMBIO_DE_FACTURA}:${avisoId}:${String(intento)}`;

/** Cuánto para atrás se mira y cuántos pedidos por pasada. */
export const DIAS_DEL_REPASO_DE_AVISOS = 120;
const PEDIDOS_POR_PASADA = 200;
const MS_POR_DIA = 86_400_000;

type Tx = TxDeCompras & Readonly<{ trabajos?: Trabajos | undefined }>;

export type DependenciasDelRepasoDeAvisos = Readonly<{
  transacciones: Transacciones<Tx>;
  libroDeProveedores: LibroDelEnvioDelPedido &
    Pick<DependenciasDeCompras["libroDeProveedores"], "pagosACuentaImputadosAlComprobante">;
}>;

export function crearRepasoDeFacturasCambiadas(d: DependenciasDelRepasoDeAvisos) {
  return async function repasarFacturasCambiadas(
    contexto: ContextoOperativo,
  ): Promise<Resultado<Readonly<{ avisos: number }>, "NO_SE_PUDO">> {
    const { empresaId } = contexto;
    const desde = new Date(contexto.ahora.getTime() - DIAS_DEL_REPASO_DE_AVISOS * MS_POR_DIA);
    const ids = await d.transacciones.ejecutar({ contexto }, async (tx) =>
      ok(await tx.avisosDeCambio.pedidosEnviadosDesde(empresaId, desde, PEDIDOS_POR_PASADA)),
    );
    if (!ids.ok) return err("NO_SE_PUDO");
    let avisos = 0;
    // Un pedido por transacción: uno que falla no frena a los demás.
    let fallas = 0;
    for (const pedidoId of ids.valor) {
      const r = await d.transacciones.ejecutar({ contexto }, (tx) =>
        repasarUnPedido(d, tx, contexto, pedidoId),
      );
      if (r.ok) avisos += r.valor;
      else fallas += 1;
    }
    return fallas === 0 ? ok({ avisos }) : err("NO_SE_PUDO");
  };
}

/** Los pagos a cuenta y los anticipos aplicados a esa factura que se declararon fuera del pedido. Un anticipo cuenta solo si hoy queda algo aplicado: deshecho, no avisa. */
async function pagosPorFuera(
  d: DependenciasDelRepasoDeAvisos,
  tx: Tx,
  contexto: ContextoOperativo,
  pedidoId: string,
  comprobanteId: string,
): Promise<Resultado<readonly string[], "NO_SE_PUDO">> {
  const { empresaId } = contexto;
  const alPagar = await tx.pedidosDePago.pagosACuentaPorFuera(empresaId, pedidoId, comprobanteId);
  const alAplicar = await tx.pedidosDePago.aplicacionesPorFuera(empresaId, pedidoId, comprobanteId);
  if (alAplicar.length === 0) return ok(alPagar);
  const vigentes = await d.libroDeProveedores.pagosACuentaImputadosAlComprobante(tx, contexto, {
    comprobanteId,
  });
  if (!vigentes.ok) return err("NO_SE_PUDO");
  const aplicados = alAplicar.filter((id) => vigentes.valor.includes(id));
  return ok([...new Set([...alPagar, ...aplicados])].sort());
}

async function repasarUnPedido(
  d: DependenciasDelRepasoDeAvisos,
  tx: Tx,
  contexto: ContextoOperativo,
  pedidoId: string,
): Promise<Resultado<number, "NO_SE_PUDO">> {
  const { empresaId } = contexto;
  if (tx.trabajos === undefined) return err("NO_SE_PUDO");
  await tx.pedidosDePago.bloquearElPedido(empresaId, pedidoId);
  const pedido = await tx.pedidosDePago.porId(empresaId, pedidoId);
  if (pedido === null || (await tx.pedidosDePago.espejoDe(empresaId, pedidoId)) !== null) {
    return ok(0);
  }
  const abiertos = await d.libroDeProveedores.cargosAbiertosDelProveedor(tx, contexto, {
    proveedorId: pedido.proveedorId,
  });
  if (!abiertos.ok) return err("NO_SE_PUDO");
  const pendientes = new Map(
    abiertos.valor.map((a) => [a.comprobanteId, leerImporte(a.pendiente) ?? 0n]),
  );
  let total = 0n;
  const cambios = [];
  for (const linea of await tx.pedidosDePago.lineasDe(empresaId, pedidoId)) {
    const comprobante = await tx.comprobantesDeProveedor.obtener(empresaId, linea.comprobanteId);
    if (comprobante === null) return err("NO_SE_PUDO");
    const pago = await tx.pagosDeProveedor.vigenteDe(empresaId, linea.comprobanteId);
    // «Pagada por otro lado» es lo que se contestó al registrar el pago, sea el medio que sea. Sin pregunta (un pago anterior al pedido) no se avisa.
    const esDelPedido =
      pago === null ? null : await tx.pedidosDePago.elPagoEsDelPedido(empresaId, pago.id, pedidoId);
    const pedida = leerImporte(linea.importe) ?? 0n;
    const porFuera = await pagosPorFuera(d, tx, contexto, pedidoId, linea.comprobanteId);
    if (!porFuera.ok) return porFuera;
    const situacion = situacionDeLaLinea({
      pedido: pedida,
      anulada: comprobante.estado === "ANULADO",
      pago: pago === null ? null : { id: pago.id, esDelPedido: esDelPedido !== false },
      pagosACuentaPorFuera: porFuera.valor,
      acreditado:
        leerImporte(await tx.notasDeCredito.acreditadoDe(empresaId, linea.comprobanteId)) ?? 0n,
      pendiente: pendientes.get(linea.comprobanteId) ?? 0n,
    });
    total += situacion.queda;
    if (situacion.cambio !== null) {
      cambios.push({ linea, ...situacion.cambio, queda: situacion.queda });
    }
  }
  if (cambios.length === 0) return ok(0);
  const conRespuesta = await tx.avisosDeCambio.hayArchivoDeRespuesta(empresaId, pedidoId);
  let creados = 0;
  for (const c of cambios) {
    const avisoId = await tx.avisosDeCambio.crear(empresaId, {
      pedidoId,
      comprobanteId: c.linea.comprobanteId,
      tipo: c.tipo,
      firma: c.firma,
      importe: c.linea.importe,
      nuevo: textoDeImporte(c.queda),
      total: textoDeImporte(total),
      conRespuesta,
    });
    if (avisoId === null) continue;
    creados += 1;
    await tx.trabajos.encolar({
      empresaId,
      tipo: TRABAJO_AVISAR_CAMBIO_DE_FACTURA,
      datos: { avisoId },
      claveDeIdempotencia: claveDelAviso(avisoId, 1),
    });
    await tx.auditoria.registrar({
      empresaId,
      actorPersonaId: null,
      accion: "AVISO_DE_CAMBIO_CREADO",
      entidad: "pedido_de_pago",
      entidadId: pedidoId,
      despues: { tipo: c.tipo, comprobanteId: c.linea.comprobanteId, conRespuesta },
    });
  }
  return ok(creados);
}
