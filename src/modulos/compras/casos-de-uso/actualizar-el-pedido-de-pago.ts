import { accionesDeCaso } from "../../../capacidades/permisos/declaracion";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok } from "../../../primitivas/resultado/resultado";
import type { Resultado } from "../../../primitivas/resultado/resultado";
import { esUuid } from "../dominio/identificadores";
import { MOTIVOS_DEL_ENVIO } from "../dominio/motivos-del-envio";
import { autorizar, exigirAlcanceDeTodas, traducir } from "./comun";
import { DECLARACIONES } from "./declaraciones";
import {
  claveDelPedido,
  crearPedidosEnTx,
  leerEntradaDePedido,
  type DependenciasDeCompras,
  type EntradaDeEnviarPedido,
  type PedidoCreado,
  type TxConTrabajos,
} from "./enviar-pedido-de-pago";
import type { ErrorDeCompras } from "./errores";
import { anularPedidoEnTx } from "./pedidos-de-pago";

/** El motivo que queda en la anulación del pedido reemplazado. */
export const MOTIVO_DE_IMPORTE_ACTUALIZADO = "Se actualizó el importe";

export type EntradaDeActualizarPedido = EntradaDeEnviarPedido & Readonly<{ pedidoId: string }>;
type R<S> = Resultado<S, ErrorDeCompras>;

/**
 * ACTUALIZAR EL IMPORTE Y MANDAR (DEC-COM-282): un pedido cuyo correo no salió porque después se pagó algo se reemplaza por otro, con los importes que la persona confirma. En UNA transacción: se anula el viejo
 * (queda su espejo y su auditoría) y se crea el nuevo con las mismas reglas que cualquier pedido; si el nuevo no entra, el viejo queda como estaba. Los importes de un pedido nunca se editan. Pide enviar Y anular.
 * Solo facturas del pedido viejo. Repetir la misma clave (doble clic) devuelve el pedido ya creado.
 */
export function armarActualizarPedidoDePago(dependencias: DependenciasDeCompras) {
  return async function actualizarPedidoDePago(
    contexto: ContextoOperativo,
    entrada: EntradaDeActualizarPedido,
  ): Promise<R<PedidoCreado>> {
    const { empresaId, personaId: persona } = contexto;
    if (persona === null) return err("SIN_PERMISO");
    if (!esUuid(entrada.pedidoId)) return err("PEDIDO_DE_PAGO_NO_ENCONTRADO");
    const leido = leerEntradaDePedido(entrada);
    if (!leido.ok) return leido;
    const generarToken = dependencias.tokenDeRespuesta;
    if (generarToken === undefined) return err("PEDIDO_DE_PAGO_INVALIDO");
    return traducir(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (transaccion): Promise<R<PedidoCreado>> => {
          const tx: TxConTrabajos = transaccion;
          for (const declaracion of [
            DECLARACIONES.actualizarPedidoDePago,
            DECLARACIONES.anularPedidoDePago,
          ]) {
            const permiso = await autorizar(
              tx,
              contexto,
              dependencias.reglas,
              accionesDeCaso(declaracion),
            );
            if (!permiso.ok) return permiso;
          }
          const alcance = await exigirAlcanceDeTodas(tx, contexto);
          if (!alcance.ok) return alcance;
          const { trabajos } = tx;
          if (trabajos === undefined) return err("PEDIDO_DE_PAGO_INVALIDO");
          const pedido = await tx.pedidosDePago.porId(empresaId, entrada.pedidoId);
          if (pedido === null || pedido.anulaA !== null) return err("PEDIDO_DE_PAGO_NO_ENCONTRADO");
          // Las facturas primero y en el mismo orden que un pedido nuevo o un pago; el pedido, después.
          for (const id of [...leido.valor.pedidas.keys()].sort()) {
            const comprobante = await tx.comprobantesDeProveedor.bloquear(empresaId, id);
            if (comprobante === null) return err("COMPROBANTE_NO_ENCONTRADO");
          }
          await tx.pedidosDePago.bloquearElPedido(empresaId, pedido.id);
          const crear = () =>
            crearPedidosEnTx(
              { ...tx, trabajos },
              contexto,
              dependencias,
              leido.valor,
              persona,
              generarToken,
            );
          const suyas = new Set(
            (await tx.pedidosDePago.lineasDe(empresaId, pedido.id)).map((l) => l.comprobanteId),
          );
          if (![...leido.valor.pedidas.keys()].every((id) => suyas.has(id))) {
            return err("PEDIDO_DE_PAGO_INVALIDO");
          }
          // La repetición va antes de mirar el estado de hoy: el viejo ya está anulado por la primera vez.
          const clave = claveDelPedido(leido.valor.clave, pedido.proveedorId);
          if ((await tx.pedidosDePago.porClave(empresaId, clave)) === null) {
            if ((await tx.pedidosDePago.espejoDe(empresaId, pedido.id)) !== null) {
              return err("PEDIDO_DE_PAGO_YA_ANULADO");
            }
            const envios = await tx.pedidosDePago.enviosDe(empresaId, pedido.id);
            const ultimo = envios.at(-1);
            if (
              envios.some((e) => e.resultado === "ENVIADO") ||
              ultimo?.resultado !== "FALLO_DEFINITIVO" ||
              ultimo.motivo !== MOTIVOS_DEL_ENVIO.DEUDA_CAMBIADA
            ) {
              return err("PEDIDO_DE_PAGO_INVALIDO");
            }
            await anularPedidoEnTx(tx, contexto, pedido, MOTIVO_DE_IMPORTE_ACTUALIZADO, persona);
          }
          const hecho = await crear();
          if (!hecho.ok) return hecho;
          const nuevo = hecho.valor.pedidos[0];
          return nuevo === undefined ? err("PEDIDO_DE_PAGO_INVALIDO") : ok(nuevo);
        },
      ),
    );
  };
}
