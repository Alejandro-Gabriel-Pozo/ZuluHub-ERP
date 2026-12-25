import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { Transacciones } from "../../../puertos/transacciones";
import type { Trabajos } from "../../../puertos/trabajos";
import { situacionDeLaLinea } from "../dominio/aviso-de-cambio";
import { leerImporte, textoDeImporte } from "../dominio/decimal";
import type { TxDeCompras } from "./contrato";
import type { LibroDelEnvioDelPedido } from "./descarte-del-envio-del-pedido";

/**
 * EL REPASO QUE DESCUBRE FACTURAS CAMBIADAS en pedidos ya enviados (dueño, 25/12/2026). Compara lo pedido con lo de hoy (anulada, nota de crédito, pagada por un medio que no es la transferencia del pedido), así
 * cubre todos los caminos sin tocar ninguno. Cada cambio se avisa UNA vez (la base lo exige). Si Administración ya respondió ese pedido con un archivo, no sale el mail: queda la alerta, hasta que el sistema registre «ya pagué»
 * (SUPUESTO (DEC-COM-253)). Corre con el contexto de sistema de UNA empresa.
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
  libroDeProveedores: LibroDelEnvioDelPedido;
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
    const porTransferencia =
      pago !== null &&
      (pago.medio === "TRANSFERENCIA" ||
        (pago.medio === "COMPUESTO" &&
          (await tx.pagosDeProveedor.mediosDe(empresaId, pago.id)).some(
            (m) => m.medio === "TRANSFERENCIA",
          )));
    const pedida = leerImporte(linea.importe) ?? 0n;
    const situacion = situacionDeLaLinea({
      pedido: pedida,
      anulada: comprobante.estado === "ANULADO",
      pago: pago === null ? null : { id: pago.id, porTransferencia },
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
  const retenido = await tx.avisosDeCambio.hayArchivoDeRespuesta(empresaId, pedidoId);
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
      retenido,
    });
    if (avisoId === null) continue;
    creados += 1;
    if (!retenido) {
      await tx.trabajos.encolar({
        empresaId,
        tipo: TRABAJO_AVISAR_CAMBIO_DE_FACTURA,
        datos: { avisoId },
        claveDeIdempotencia: claveDelAviso(avisoId, 1),
      });
    }
    await tx.auditoria.registrar({
      empresaId,
      actorPersonaId: null,
      accion: retenido ? "AVISO_DE_CAMBIO_RETENIDO" : "AVISO_DE_CAMBIO_CREADO",
      entidad: "pedido_de_pago",
      entidadId: pedidoId,
      despues: { tipo: c.tipo, comprobanteId: c.linea.comprobanteId },
    });
  }
  return ok(creados);
}
