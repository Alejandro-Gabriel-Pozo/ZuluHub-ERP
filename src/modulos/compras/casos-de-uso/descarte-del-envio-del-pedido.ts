import type { ContextoOperativo } from "../../../contexto/contexto";
import { ok, err, type Resultado } from "../../../primitivas/resultado/resultado";
import { leerImporte } from "../dominio/decimal";
import type { DependenciasDeCompras, TxDeCompras } from "./contrato";

/**
 * Cuándo el correo de un pedido de pago YA NO corresponde y la constancia de cada intento de envío. Lo que se pidió se comparó con la deuda al crear el pedido; el correo sale después y en el medio la factura se puede
 * anular, pagar o rebajar con una nota. Entonces no sale: tampoco por las otras facturas (el total ya no vale), y nunca se recalcula ni se manda otro importe (el pedido se anula y se vuelve a pedir).
 */

const DESCARTE = {
  FACTURA_ANULADA: "Una factura del pedido se anuló antes de enviarse",
  DEUDA_CAMBIADA: "Lo que se debe de una factura del pedido cambió antes de enviarse",
} as const;

export type NotaDeDescarte = `OMITIDO: ${keyof typeof DESCARTE}`;

export type Intento = Readonly<{
  resultado: "ENVIADO" | "FALLO_DEFINITIVO" | "FALLO_REINTENTABLE";
  idDelProveedor?: string | null;
  messageId?: string | null;
  motivo?: string | null;
}>;

export type LibroDelEnvioDelPedido = Pick<
  DependenciasDeCompras["libroDeProveedores"],
  "cargosAbiertosDelProveedor" | "hayPagoImputadoDesde"
>;

/** La fila del intento y la auditoría, juntas, en la transacción de quien llama. */
export async function dejarConstancia(
  tx: Pick<TxDeCompras, "pedidosDePago" | "auditoria">,
  empresaId: ContextoOperativo["empresaId"],
  pedidoId: string,
  hecho: Intento,
): Promise<void> {
  const fila = await tx.pedidosDePago.registrarEnvio(empresaId, {
    pedidoId,
    resultado: hecho.resultado,
    idDelProveedor: hecho.idDelProveedor ?? null,
    messageId: hecho.messageId ?? null,
    motivo: hecho.motivo ?? null,
  });
  await tx.auditoria.registrar({
    empresaId,
    actorPersonaId: null,
    accion:
      hecho.resultado === "ENVIADO" ? "PEDIDO_DE_PAGO_ENVIADO" : "PEDIDO_DE_PAGO_ENVIO_FALLIDO",
    entidad: "pedidoDeLaLineade_pago",
    entidadId: pedidoId,
    despues: { intento: fila.intento, resultado: hecho.resultado },
  });
}

/**
 * `null` si el correo puede salir. Si no, deja la constancia (FALLO_DEFINITIVO, que además deja anular el pedido desde la factura) y la auditoría UNA vez (repetir el trabajo no agrega filas) y devuelve la nota
 * del trabajo. Quien llama ya tiene el bloqueo del pedido. Una factura deja de corresponder si está anulada, tiene un pago vigente, recibió un pago a cuenta DESPUÉS del pedido (SUPUESTO (DEC-COM-231): aunque todavía se deba lo pedido) o se debe menos de lo pedido; sin poder leer la deuda, error (no se envía).
 */
export async function descartarSiYaNoCorresponde(
  tx: TxDeCompras,
  contexto: ContextoOperativo,
  libro: LibroDelEnvioDelPedido,
  pedido: Readonly<{ id: string; proveedorId: string; registradoEn: Date }>,
): Promise<Resultado<NotaDeDescarte | null, "SIN_DEUDA_LEGIBLE">> {
  const { empresaId } = contexto;
  const abiertos = await libro.cargosAbiertosDelProveedor(tx, contexto, {
    proveedorId: pedido.proveedorId,
  });
  if (!abiertos.ok) return err("SIN_DEUDA_LEGIBLE");
  const pendientes = new Map(
    abiertos.valor.map((a) => [a.comprobanteId, leerImporte(a.pendiente)]),
  );
  let causa: keyof typeof DESCARTE | null = null;
  for (const linea of await tx.pedidosDePago.lineasDe(empresaId, pedido.id)) {
    const c = await tx.comprobantesDeProveedor.obtener(empresaId, linea.comprobanteId);
    if (c?.estado === "ANULADO") {
      causa = "FACTURA_ANULADA";
      break;
    }
    const pendiente = pendientes.get(linea.comprobanteId) ?? null;
    const pedidoDeLaLinea = leerImporte(linea.importe);
    const pagoPosterior = await libro.hayPagoImputadoDesde(tx, contexto, {
      comprobanteId: linea.comprobanteId,
      desde: pedido.registradoEn,
    });
    if (!pagoPosterior.ok) return err("SIN_DEUDA_LEGIBLE");
    if (
      pagoPosterior.valor ||
      pendiente === null ||
      pedidoDeLaLinea === null ||
      pendiente < pedidoDeLaLinea ||
      (await tx.pagosDeProveedor.vigenteDe(empresaId, linea.comprobanteId)) !== null
    ) {
      causa = "DEUDA_CAMBIADA";
    }
  }
  if (causa === null) return ok(null);
  const envios = await tx.pedidosDePago.enviosDe(empresaId, pedido.id);
  if (!envios.some((e) => e.resultado === "FALLO_DEFINITIVO")) {
    await dejarConstancia(tx, empresaId, pedido.id, {
      resultado: "FALLO_DEFINITIVO",
      motivo: DESCARTE[causa],
    });
  }
  const nota: NotaDeDescarte = `OMITIDO: ${causa}`;
  return ok(nota);
}
