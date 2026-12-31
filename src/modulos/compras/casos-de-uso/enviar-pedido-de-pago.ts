import { accionesDeCaso } from "../../../capacidades/permisos/declaracion";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { TOPE_DE_ADJUNTOS_DE_CORREO_EN_BYTES } from "../../../puertos/correo";
import type { Trabajos } from "../../../puertos/trabajos";
import { textoDeUnaLineaDesdeTexto } from "../../../primitivas/texto/texto-de-una-linea";
import { LARGO_MAXIMO_DE_LA_NOTA_DEL_PEDIDO } from "../dominio/destinatario-de-pedidos";
import { huellaDeComando } from "../dominio/huella";
import { leerImporte, textoDeImporte } from "../dominio/decimal";
import { esUuid } from "../dominio/identificadores";
import type { ArchivoDePedido, LineaDePedido } from "../persistencia/pedidos-guardados";
import { autorizar, exigirAlcanceDeTodas, traducir } from "./comun";
import type { DependenciasDeCompras as DependenciasBase, TxDeCompras } from "./contrato";
import { DECLARACIONES } from "./declaraciones";
import type { ErrorDeCompras } from "./errores";
import { MAXIMO_DE_FACTURAS_DEL_PEDIDO, sePuedePedir } from "./pedibilidad";

type R<S> = Resultado<S, ErrorDeCompras>;

/** El nombre del trabajo que manda el mail del pedido (lo ejecuta el procesador de la cola; ver `src/composicion/trabajos.ts`). */
export const TRABAJO_ENVIAR_PEDIDO_DE_PAGO = "enviar_pedido_de_pago";
/** La clave de idempotencia del trabajo: UNO por pedido. */
export const claveDelReenvioDelPedido = (pedidoId: string, numeroDeEnvio: number): string =>
  `${claveDelEnvioDelPedido(pedidoId)}:${String(numeroDeEnvio)}`;
export const claveDelEnvioDelPedido = (pedidoId: string): string =>
  `compras.enviar_pedido_de_pago:${pedidoId}`;

/**
 * Lo que suma el pedido de pago a las dependencias de compras: el generador del token de respuesta (un secreto al azar de 128 bits en hexadecimal; el módulo no usa azar, lo pone la composición). Sin él no se crea
 * ningún pedido (cierra). La cola de trabajos viene en la transacción (`tx.trabajos`), como en el resto de los módulos; sin ella tampoco se crea nada.
 */
export type ConEnvioDePedidos = Readonly<{ tokenDeRespuesta?: (() => string) | undefined }>;
export type DependenciasDeCompras = DependenciasBase & ConEnvioDePedidos;
export type TxConTrabajos = TxDeCompras & Readonly<{ trabajos?: Trabajos | undefined }>;

export type EntradaDeEnviarPedido = Readonly<{
  /** La clave de la pantalla (una por clic): letras, números, `_` y `-`, de 16 a 90. Con varios proveedores, cada pedido deriva la suya. */
  clave: string;
  nota?: string | undefined;
  facturas: readonly Readonly<{ comprobanteId: string; importe: string }>[];
  /** Los proveedores cuyo pedido sale SIN archivos porque la persona lo eligió (dueño: cuando pasan el tope del correo). */
  sinArchivosDe?: readonly string[] | undefined;
  /** Lo pone el SERVIDOR cuando no hay correo o recepción configurados (nunca el navegador): el pedido se arma y no se manda (DEC-COM-276). */
  sinCorreo?: boolean | undefined;
}>;
export type PedidoCreado = Readonly<{
  pedidoId: string;
  numero: number;
  proveedorId: string;
  total: string;
  yaExistia: boolean;
  /** `false`: se armó sin mandarlo (sin correo o sin destinatario). */
  porCorreo: boolean;
}>;
export type SalidaDeEnviarPedido = Readonly<{ pedidos: readonly PedidoCreado[] }>;

const FORMA_DE_LA_CLAVE = /^[A-Za-z0-9_-]{16,90}$/;
/** La clave de un pedido de UN proveedor: la de la pantalla más el proveedor (sin guiones), siempre dentro de los 128 de la base. */
export const claveDelPedido = (clave: string, proveedorId: string): string =>
  `${clave}-${proveedorId.replaceAll("-", "")}`;

export type PedidoLeido = Readonly<{
  clave: string;
  nota: string | null;
  pedidas: ReadonlyMap<string, bigint>;
  sinArchivosDe: ReadonlySet<string>;
  sinCorreo: boolean;
}>;

/** La forma de lo que llega del formulario: clave, facturas sin repetir con importe positivo, nota y proveedores sin archivos. No mira la base. */
export function leerEntradaDePedido(entrada: EntradaDeEnviarPedido): R<PedidoLeido> {
  if (!FORMA_DE_LA_CLAVE.test(entrada.clave)) return err("IDENTIFICADOR_INVALIDO");
  if (entrada.facturas.length === 0 || entrada.facturas.length > MAXIMO_DE_FACTURAS_DEL_PEDIDO) {
    return err("PEDIDO_DE_PAGO_INVALIDO");
  }
  const pedidas = new Map<string, bigint>();
  for (const f of entrada.facturas) {
    if (!esUuid(f.comprobanteId) || pedidas.has(f.comprobanteId)) {
      return err("PEDIDO_DE_PAGO_INVALIDO");
    }
    const centavos = leerImporte(f.importe);
    if (centavos === null || centavos <= 0n) return err("PEDIDO_DE_PAGO_INVALIDO");
    pedidas.set(f.comprobanteId, centavos);
  }
  let nota: string | null = null;
  if (entrada.nota !== undefined && entrada.nota.trim() !== "") {
    const leida = textoDeUnaLineaDesdeTexto(entrada.nota, {
      maximo: LARGO_MAXIMO_DE_LA_NOTA_DEL_PEDIDO,
      exigirUnaLetra: false,
    });
    if (!leida.ok) return err("PEDIDO_DE_PAGO_INVALIDO");
    nota = leida.valor;
  }
  const sinArchivosDe = new Set(entrada.sinArchivosDe ?? []);
  if (![...sinArchivosDe].every(esUuid)) return err("PEDIDO_DE_PAGO_INVALIDO");
  return ok({
    clave: entrada.clave,
    nota,
    pedidas,
    sinArchivosDe,
    sinCorreo: entrada.sinCorreo === true,
  });
}

/**
 * Crea los pedidos (uno por proveedor) DENTRO de la transacción de quien llama, que ya autorizó. Un error devuelto deshace todo. Lo usan enviar y actualizar el importe (C2).
 */
export async function crearPedidosEnTx(
  tx: TxConTrabajos & Readonly<{ trabajos: Trabajos }>,
  contexto: ContextoOperativo,
  dependencias: DependenciasDeCompras,
  leido: PedidoLeido,
  persona: NonNullable<ContextoOperativo["personaId"]>,
  generarToken: () => string,
): Promise<R<SalidaDeEnviarPedido>> {
  const { empresaId } = contexto;
  const { nota, pedidas, sinArchivosDe } = leido;
  const ids = [...pedidas.keys()].sort();
  // Bloqueo por factura, por id ascendente: lo pendiente se lee DESPUÉS, ya bajo bloqueo.
  const porProveedor = new Map<string, string[]>();
  for (const id of ids) {
    const comprobante = await tx.comprobantesDeProveedor.bloquear(empresaId, id);
    if (comprobante === null) return err("COMPROBANTE_NO_ENCONTRADO");
    porProveedor.set(comprobante.proveedorId, [
      ...(porProveedor.get(comprobante.proveedorId) ?? []),
      id,
    ]);
  }
  const destinatario = await tx.pedidosDePago.destinatarioVigente(empresaId);
  const creados: PedidoCreado[] = [];
  for (const proveedorId of [...porProveedor.keys()].sort()) {
    const deEste = porProveedor.get(proveedorId) ?? [];
    const lineas: LineaDePedido[] = deEste.map((id) => ({
      comprobanteId: id,
      importe: textoDeImporte(pedidas.get(id) ?? 0n),
    }));
    const clave = claveDelPedido(leido.clave, proveedorId);
    const sinArchivos = sinArchivosDe.has(proveedorId);
    // La elección es parte del pedido: la misma clave con otra elección no devuelve lo hecho. Sin elegirla, la huella es la de siempre.
    const huella = huellaDeComando(
      "enviar_pedido_de_pago",
      sinArchivos ? [proveedorId, nota, "SIN_ARCHIVOS"] : [proveedorId, nota],
      lineas.map((l) => [l.comprobanteId, l.importe]),
    );
    // La repetición va ANTES de mirar el estado de hoy (saldo, destinatario): el mismo pedido devuelve lo hecho.
    const previo = await tx.pedidosDePago.porClave(empresaId, clave);
    if (previo !== null) {
      if (previo.huella !== huella) return err("PEDIDO_DE_PAGO_CLAVE_REUTILIZADA");
      creados.push({
        pedidoId: previo.id,
        numero: previo.numero ?? 0,
        proveedorId,
        total: previo.total,
        yaExistia: true,
        porCorreo: previo.destinatario !== null,
      });
      continue;
    }
    // Sin destinatario o sin correo no sale ningún mail: se guarda sin destinatario, que es como se sabe que no se mandó.
    const para = leido.sinCorreo ? null : (destinatario?.direccion ?? null);
    const abiertos = await dependencias.libroDeProveedores.cargosAbiertosDelProveedor(
      tx,
      contexto,
      { proveedorId },
    );
    if (!abiertos.ok) return err(abiertos.error);
    const pendientes = new Map(
      abiertos.valor.map((a) => [a.comprobanteId, leerImporte(a.pendiente) ?? 0n]),
    );
    let total = 0n;
    let bytes = 0;
    const archivos = new Map<string, ArchivoDePedido>();
    for (const id of deEste) {
      const comprobante = await tx.comprobantesDeProveedor.bloquear(empresaId, id);
      if (comprobante === null || !(await sePuedePedir(tx, empresaId, comprobante))) {
        return err("PEDIDO_DE_PAGO_FACTURA_NO_PEDIBLE");
      }
      const pendiente = pendientes.get(id);
      if (pendiente === undefined || pendiente <= 0n) {
        return err("PEDIDO_DE_PAGO_FACTURA_NO_PEDIBLE");
      }
      const pedido = pedidas.get(id) ?? 0n;
      if (pedido > pendiente) return err("PEDIDO_DE_PAGO_EXCEDE_EL_SALDO");
      total += pedido;
      const adjuntos = sinArchivos
        ? []
        : await tx.adjuntosDeCompras.vigentesDe(empresaId, { tipo: "COMPROBANTE", id });
      for (const adjunto of adjuntos) {
        if (archivos.has(adjunto.id)) continue;
        archivos.set(adjunto.id, {
          adjuntoId: adjunto.id,
          tamanoEnBytes: adjunto.tamanoEnBytes,
        });
        bytes += adjunto.tamanoEnBytes;
      }
    }
    if (bytes > TOPE_DE_ADJUNTOS_DE_CORREO_EN_BYTES) {
      return err("PEDIDO_DE_PAGO_ARCHIVOS_EXCEDEN");
    }
    const creado = await tx.pedidosDePago.insertar(empresaId, {
      proveedorId,
      nota,
      destinatario: para,
      tokenDeRespuesta: generarToken(),
      total: textoDeImporte(total),
      claveDeIdempotencia: clave,
      huella,
      registradoPor: persona,
      lineas,
      archivos: [...archivos.values()],
    });
    if (para !== null) {
      await tx.trabajos.encolar({
        empresaId,
        tipo: TRABAJO_ENVIAR_PEDIDO_DE_PAGO,
        datos: { pedidoId: creado.id },
        claveDeIdempotencia: claveDelEnvioDelPedido(creado.id),
      });
    }
    await tx.auditoria.registrar({
      empresaId,
      actorPersonaId: persona,
      accion: "PEDIDO_DE_PAGO_CREADO",
      entidad: "pedido_de_pago",
      entidadId: creado.id,
      despues: {
        numero: creado.numero,
        proveedorId,
        total: textoDeImporte(total),
        facturas: lineas.length,
        archivos: archivos.size,
        ...(sinArchivos ? { sinArchivosPorEleccion: true } : {}),
        ...(para === null ? { sinCorreo: true } : {}),
      },
    });
    creados.push({
      pedidoId: creado.id,
      numero: creado.numero,
      proveedorId,
      total: textoDeImporte(total),
      yaExistia: false,
      porCorreo: para !== null,
    });
  }
  return ok({ pedidos: creados });
}

/**
 * ENVIAR el pedido de pago a Administración (0196; enviar es aprobar: no hay paso intermedio). Crea UN pedido por proveedor (si las facturas son de varios, todos en la MISMA transacción, cada uno con su clave derivada),
 * deja el trabajo que manda el correo en la cola y audita; el correo sale después, fuera de la transacción. Guard `pedidos_de_pago.enviar` y alcance sobre TODAS las sucursales (SUPUESTO (DEC-COM-196): la deuda es de la
 * empresa; falla cerrado). Las facturas se bloquean por id ascendente (el mismo orden que el pago: dos pedidos o un pago con las mismas facturas no se traban) y el saldo se lee bajo ese bloqueo. Una factura se puede pedir si
 * no está anulada, es pagable, no tiene un pago vigente, no tiene OTRO pedido vigente (SUPUESTO (DEC-COM-197): se anula para volver a pedir) y lo pedido no pasa de lo que se debe. Repetir la misma clave con lo mismo devuelve lo hecho (`yaExistia`) sin
 * escribir; con otra cosa, `PEDIDO_DE_PAGO_CLAVE_REUTILIZADA`. Los archivos que viajan son los adjuntos vigentes de las facturas (hasta 28 MB en total; si pasan, no se crea nada y la persona elige sacar facturas o mandar sin archivos: con esa elección no se anota ningún archivo). Dinero: centavos enteros, nunca `number`.
 */
export function armarEnviarPedidoDePago(dependencias: DependenciasDeCompras) {
  return async function enviarPedidoDePago(
    contexto: ContextoOperativo,
    entrada: EntradaDeEnviarPedido,
  ): Promise<R<SalidaDeEnviarPedido>> {
    if (contexto.personaId === null) return err("SIN_PERMISO");
    const persona = contexto.personaId;
    const leido = leerEntradaDePedido(entrada);
    if (!leido.ok) return leido;
    const generarToken = dependencias.tokenDeRespuesta;
    if (generarToken === undefined) return err("PEDIDO_DE_PAGO_INVALIDO");
    return traducir(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (transaccion): Promise<R<SalidaDeEnviarPedido>> => {
          const tx: TxConTrabajos = transaccion;
          const permiso = await autorizar(
            tx,
            contexto,
            dependencias.reglas,
            accionesDeCaso(DECLARACIONES.enviarPedidoDePago),
          );
          if (!permiso.ok) return permiso;
          const alcance = await exigirAlcanceDeTodas(tx, contexto);
          if (!alcance.ok) return alcance;
          const { trabajos } = tx;
          if (trabajos === undefined) return err("PEDIDO_DE_PAGO_INVALIDO");
          return crearPedidosEnTx(
            { ...tx, trabajos },
            contexto,
            dependencias,
            leido.valor,
            persona,
            generarToken,
          );
        },
      ),
    );
  };
}
