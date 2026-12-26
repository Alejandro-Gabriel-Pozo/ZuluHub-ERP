import type { ContextoOperativo } from "../../../contexto/contexto";
import { ok, err, type Resultado } from "../../../primitivas/resultado/resultado";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { Transacciones } from "../../../puertos/transacciones";
import { puedeSalirEnElMail } from "../dominio/cuenta-bancaria";
import { leerImporte } from "../dominio/decimal";
import { MOTIVOS_DEL_ENVIO, type CausaDelEnvio } from "../dominio/motivos-del-envio";
import type { DependenciasDeCompras, TxDeCompras } from "./contrato";

/**
 * Cuándo el correo de un pedido de pago YA NO corresponde y la constancia de cada intento de envío. Lo que se pidió se comparó con la deuda al crear el pedido; el correo sale después y en el medio la factura se puede
 * anular, pagar o rebajar con una nota. Entonces no sale: tampoco por las otras facturas (el total ya no vale), y nunca se recalcula ni se manda otro importe (el pedido se anula y se vuelve a pedir).
 */

type CausaDeDescarte = Extract<CausaDelEnvio, "FACTURA_ANULADA" | "DEUDA_CAMBIADA">;

export type NotaDeDescarte = `OMITIDO: ${CausaDeDescarte}`;

export type Intento = Readonly<{
  numeroDeEnvio: number;
  resultado: "ENVIADO" | "FALLO_DEFINITIVO" | "FALLO_REINTENTABLE";
  idDelProveedor?: string | null;
  messageId?: string | null;
  asunto?: string | null;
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
    numeroDeEnvio: hecho.numeroDeEnvio,
    resultado: hecho.resultado,
    idDelProveedor: hecho.idDelProveedor ?? null,
    asunto: hecho.asunto ?? null,
    messageId: hecho.messageId ?? null,
    motivo: hecho.motivo ?? null,
  });
  await tx.auditoria.registrar({
    empresaId,
    actorPersonaId: null,
    accion:
      hecho.resultado === "ENVIADO" ? "PEDIDO_DE_PAGO_ENVIADO" : "PEDIDO_DE_PAGO_ENVIO_FALLIDO",
    entidad: "pedido_de_pago",
    entidadId: pedidoId,
    despues: {
      intento: fila.intento,
      numeroDeEnvio: hecho.numeroDeEnvio,
      resultado: hecho.resultado,
    },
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
  envio: Readonly<{ numeroDeEnvio: number }>,
): Promise<Resultado<NotaDeDescarte | null, "SIN_DEUDA_LEGIBLE">> {
  const { empresaId } = contexto;
  const abiertos = await libro.cargosAbiertosDelProveedor(tx, contexto, {
    proveedorId: pedido.proveedorId,
  });
  if (!abiertos.ok) return err("SIN_DEUDA_LEGIBLE");
  const pendientes = new Map(
    abiertos.valor.map((a) => [a.comprobanteId, leerImporte(a.pendiente)]),
  );
  let causa: CausaDeDescarte | null = null;
  for (const linea of await tx.pedidosDePago.lineasDe(empresaId, pedido.id)) {
    const c = await tx.comprobantesDeProveedor.obtener(empresaId, linea.comprobanteId);
    if (c?.estado === "ANULADO") {
      causa = "FACTURA_ANULADA";
      break;
    }
    const pendiente = pendientes.get(linea.comprobanteId) ?? null;
    const importePedido = leerImporte(linea.importe);
    const pagoPosterior = await libro.hayPagoImputadoDesde(tx, contexto, {
      comprobanteId: linea.comprobanteId,
      desde: pedido.registradoEn,
    });
    if (!pagoPosterior.ok) return err("SIN_DEUDA_LEGIBLE");
    if (
      pagoPosterior.valor ||
      pendiente === null ||
      importePedido === null ||
      pendiente < importePedido ||
      (await tx.pagosDeProveedor.vigenteDe(empresaId, linea.comprobanteId)) !== null
    ) {
      causa = "DEUDA_CAMBIADA";
    }
  }
  if (causa === null) return ok(null);
  const envios = await tx.pedidosDePago.enviosDe(empresaId, pedido.id);
  if (
    !envios.some(
      (e) => e.numeroDeEnvio === envio.numeroDeEnvio && e.resultado === "FALLO_DEFINITIVO",
    )
  ) {
    await dejarConstancia(tx, empresaId, pedido.id, {
      numeroDeEnvio: envio.numeroDeEnvio,
      resultado: "FALLO_DEFINITIVO",
      motivo: MOTIVOS_DEL_ENVIO[causa],
    });
  }
  const nota: NotaDeDescarte = `OMITIDO: ${causa}`;
  return ok(nota);
}

type DependenciasDeLaConstancia = Readonly<{ transacciones: Transacciones<TxDeCompras> }>;

/** ¿La cuenta con la que se armó el mail sigue siendo la vigente y puede salir? Sin poder leerlo, no (falla cerrado). */
export async function sigueValiendo(
  d: DependenciasDeLaConstancia,
  contexto: ContextoOperativo,
  listo: Readonly<{ proveedorId: string; cuentaId: string | null }>,
): Promise<boolean> {
  const r = await d.transacciones.ejecutar({ contexto }, async (tx) => {
    const vigente = await tx.cuentasBancarias.vigente(contexto.empresaId, listo.proveedorId);
    return ok(vigente !== null && vigente.id === listo.cuentaId && puedeSalirEnElMail(vigente));
  });
  return r.ok && r.valor;
}

/** Deja la constancia del intento bajo el bloqueo del pedido, en su propia transacción. `false` si no se pudo guardar. */
export async function registrar(
  d: DependenciasDeLaConstancia,
  contexto: ContextoOperativo,
  empresaId: EmpresaId,
  pedidoId: string,
  hecho: Intento & Readonly<{ cuentaId?: string | null }>,
): Promise<boolean> {
  const r = await d.transacciones.ejecutar({ contexto }, async (tx) => {
    await dejarConstancia(tx, empresaId, pedidoId, hecho);
    // Con qué versión de la cuenta salió, en la misma transacción que la constancia.
    if (hecho.cuentaId !== undefined && hecho.cuentaId !== null) {
      await tx.pedidosDePago.anotarCuentaDelEnvio(
        empresaId,
        pedidoId,
        hecho.numeroDeEnvio,
        hecho.cuentaId,
      );
    }
    return ok(null);
  });
  return r.ok;
}

/** Deja el envío como fallido sin mandarlo, UNA sola vez y sin auditoría (no hubo intento): quien llama tiene el bloqueo del pedido. */
export async function dejarDeMandar(
  tx: Pick<TxDeCompras, "pedidosDePago">,
  empresaId: EmpresaId,
  pedidoId: string,
  deEseNumero: readonly Readonly<{ resultado: Intento["resultado"] }>[],
  falla: Readonly<{ numeroDeEnvio: number; motivo: string }>,
): Promise<void> {
  if (deEseNumero.some((e) => e.resultado === "FALLO_DEFINITIVO")) return;
  await tx.pedidosDePago.registrarEnvio(empresaId, {
    pedidoId,
    numeroDeEnvio: falla.numeroDeEnvio,
    resultado: "FALLO_DEFINITIVO",
    idDelProveedor: null,
    messageId: null,
    motivo: falla.motivo,
  });
}
