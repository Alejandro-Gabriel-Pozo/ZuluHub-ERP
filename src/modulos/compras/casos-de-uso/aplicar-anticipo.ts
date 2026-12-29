import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { leerImporte, textoDeImporte } from "../dominio/decimal";
import { esUuid } from "../dominio/identificadores";
import { esClasePagable } from "../dominio/pago";
import { motivoDeAnulacionDesdeTexto } from "../dominio/registrar-compra";
import { autorizar, exigirAlcanceDelComprobante, traducir } from "./comun";
import type { DependenciasDeCompras, TxDeCompras } from "./contrato";
import type { ErrorDeCompras } from "./errores";
import {
  leerRespuestasSobrePedidos,
  pedidosActivosBloqueados,
  type RespuestaSobreUnPedido,
} from "./pregunta-del-pedido-a-cuenta";
import { alcanceDelPagoExistente, exigirAlcanceDeLosCentros } from "./pago-a-cuenta-comun";

type R<S> = Resultado<S, ErrorDeCompras>;

export type EntradaDeAplicarAnticipo = Readonly<{
  /** Un UUID que genera la pantalla al abrir: es la idempotencia de la aplicación. */
  clave: string;
  /** El pago a cuenta (el anticipo) del que sale el saldo a favor. */
  pagoId: string;
  /** La factura o el gasto contra el que se aplica. */
  comprobanteId: string;
  /** Texto decimal en pesos, mayor que cero. */
  importe: string;
  /** Si la factura está en un pedido de pago activo: si esta aplicación es el pago de ese pedido (una sola respuesta, la de su pedido). */
  delPedido?: readonly RespuestaSobreUnPedido[] | undefined;
}>;
export type SalidaDeAplicar = Readonly<{ yaExistia: boolean }>;

/** El pago a cuenta con lo que hace falta para operar sobre él (sus retenciones) y si ya está anulado, o `PAGO_NO_ENCONTRADO`. El estado no se rechaza acá: primero se mira si el pedido es una repetición (ver `repetido`). */
async function cargarElPago(tx: TxDeCompras, contexto: ContextoOperativo, pagoId: string) {
  const { empresaId } = contexto;
  const pago = await tx.pagosACuentaDeProveedor.obtener(empresaId, pagoId);
  if (pago === null || pago.anulaA !== null) return err("PAGO_NO_ENCONTRADO" as const);
  const anulado = (await tx.pagosACuentaDeProveedor.espejoDe(empresaId, pago.id)) !== null;
  const retenciones = (await tx.pagosACuentaDeProveedor.retencionesDe(empresaId, pago.id)).map(
    (r) => r.numero,
  );
  return ok({ pago, retenciones, anulado });
}

/** El comprobante bloqueado sobre el que se aplica o se deshace: del mismo proveedor que el pago, vigente, pagable y dentro del alcance de quien opera. */
async function comprobanteParaOperar(
  tx: TxDeCompras,
  contexto: ContextoOperativo,
  comprobanteId: string,
  proveedorId: string,
): Promise<Resultado<null, ErrorDeCompras>> {
  const { empresaId } = contexto;
  const comprobante = await tx.comprobantesDeProveedor.bloquear(empresaId, comprobanteId);
  if (comprobante === null || comprobante.proveedorId !== proveedorId) {
    return err("COMPROBANTE_NO_ENCONTRADO");
  }
  const alcance = await exigirAlcanceDelComprobante(tx, contexto, comprobante.id);
  if (!alcance.ok) return alcance;
  if (comprobante.estado === "ANULADO") return err("COMPROBANTE_ANULADO");
  if (!esClasePagable(comprobante.clase)) return err("COMPROBANTE_NO_PAGABLE");
  return ok(null);
}

/** ¿Es la misma respuesta que quedó guardada con esa clave? Sin guardar ninguna, solo si ahora tampoco se contesta. */
async function mismaRespuesta(
  tx: TxDeCompras,
  contexto: ContextoOperativo,
  clave: string,
  respuestas: readonly RespuestaSobreUnPedido[],
): Promise<boolean> {
  const guardada = await tx.pedidosDePago.respuestaDeLaAplicacion(contexto.empresaId, clave);
  if (guardada === null) return respuestas.length === 0;
  const [dada, ...otras] = respuestas;
  return (
    otras.length === 0 &&
    dada?.pedidoId === guardada.pedidoId &&
    dada.esElPago === guardada.esDelPedido
  );
}

/**
 * Aplicar un saldo a favor del proveedor (un anticipo, el excedente de un pago o una retención abierta) contra UNA factura o gasto (Compras CP-2a-2; D6 del dueño: la elige una PERSONA, desde el detalle del comprobante, como acción separada;
 * nunca automático ni dentro del alta). Toma `importe` de lo que el pago tiene abierto, en orden, y no pasa de eso ni de lo pendiente del comprobante (el tope lo impone además la base). El saldo por sucursal del libro NO se corrige
 * (D3). Guard `comprobantes_de_proveedor.pagar` y alcance sobre el comprobante y sobre los centros de costo del pago (un anticipo «sin sucursal» solo lo aplica quien alcanza TODAS). Orden de bloqueo: el comprobante y después el libro.
 * Repetición (`CLAVE_DE_IDEMPOTENCIA`): misma clave y mismo pedido devuelve `yaExistia` sin escribir ni auditar; misma clave y otro pedido, `CLAVE_REUTILIZADA`. Aplicar el mismo anticipo a dos facturas a la vez nunca pasa lo que tiene.
 * Si la factura está en un pedido de pago activo hay que contestar si es el pago de ese pedido (DEC-COM-259); se mira bajo el bloqueo del pedido (el de anularlo) y, sin la respuesta o si el pedido cambió, no queda nada escrito.
 */
export function armarAplicarAnticipoAFactura(dependencias: DependenciasDeCompras) {
  return async function aplicarAnticipoAFactura(
    contexto: ContextoOperativo,
    entrada: EntradaDeAplicarAnticipo,
  ): Promise<R<SalidaDeAplicar>> {
    const { empresaId } = contexto;
    if (contexto.personaId === null) return err("SIN_PERMISO");
    const persona = contexto.personaId;
    if (!esUuid(entrada.clave) || !esUuid(entrada.pagoId) || !esUuid(entrada.comprobanteId)) {
      return err("IDENTIFICADOR_INVALIDO");
    }
    const centavos = typeof entrada.importe === "string" ? leerImporte(entrada.importe) : null;
    if (centavos === null || centavos <= 0n) return err("IMPORTE_DE_APLICACION_INVALIDO");
    const respuestas = leerRespuestasSobrePedidos(entrada.delPedido);
    if (!respuestas.ok) return respuestas;
    return traducir(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeAplicar>> => {
          const permiso = await autorizar(tx, contexto, dependencias.reglas, [
            "comprobantes_de_proveedor.pagar",
          ]);
          if (!permiso.ok) return permiso;
          const dePago = await cargarElPago(tx, contexto, entrada.pagoId);
          if (!dePago.ok) return dePago;
          const { pago, retenciones, anulado } = dePago.valor;
          // Repetir el mismo pedido devuelve lo hecho aunque el estado haya cambiado desde entonces (pago anulado, factura anulada, aplicación deshecha); la misma clave con otra cosa es `CLAVE_REUTILIZADA`.
          const previa = await dependencias.libroDeProveedores.aplicarAnticipo(tx, contexto, {
            clave: entrada.clave,
            pagoId: pago.id,
            retenciones,
            comprobanteId: entrada.comprobanteId,
            importe: textoDeImporte(centavos),
            soloRepeticion: true,
          });
          if (!previa.ok && previa.error === "CLAVE_REUTILIZADA") return err("CLAVE_REUTILIZADA");
          if (previa.ok && previa.valor.yaExistia) {
            if (!(await mismaRespuesta(tx, contexto, entrada.clave, respuestas.valor))) {
              return err("CLAVE_REUTILIZADA");
            }
            const dentro = await alcanceDelPagoExistente(tx, contexto, dependencias, pago.id);
            return dentro.ok ? ok({ yaExistia: true }) : dentro;
          }
          if (anulado) return err("PAGO_YA_ANULADO");
          const deComprobante = await comprobanteParaOperar(
            tx,
            contexto,
            entrada.comprobanteId,
            pago.proveedorId,
          );
          if (!deComprobante.ok) return deComprobante;
          const centros = await dependencias.libroDeProveedores.centrosDeCostoDelPagoACuenta(
            tx,
            contexto,
            {
              pagoId: pago.id,
              retenciones,
            },
          );
          if (!centros.ok) return err(centros.error);
          const alcance = await exigirAlcanceDeLosCentros(tx, contexto, centros.valor);
          if (!alcance.ok) return alcance;
          const pedidos = await pedidosActivosBloqueados(
            tx,
            empresaId,
            [entrada.comprobanteId],
            [],
          );
          if (!pedidos.ok) return pedidos;
          const pedidoId = pedidos.valor.get(entrada.comprobanteId);
          const aplicado = await dependencias.libroDeProveedores.aplicarAnticipo(tx, contexto, {
            clave: entrada.clave,
            pagoId: pago.id,
            retenciones,
            comprobanteId: entrada.comprobanteId,
            importe: textoDeImporte(centavos),
          });
          if (!aplicado.ok) return err(aplicado.error);
          // El mismo envío dos veces a la vez: el segundo llega acá con lo ya hecho y se compara lo contestado. Si es nuevo, se exige la respuesta (con un error, la transacción no deja nada).
          if (aplicado.valor.yaExistia) {
            return (await mismaRespuesta(tx, contexto, entrada.clave, respuestas.valor))
              ? ok({ yaExistia: true })
              : err("CLAVE_REUTILIZADA");
          }
          const [respuesta, ...sobran] = respuestas.valor;
          if (pedidoId === undefined ? respuesta !== undefined : respuesta?.pedidoId !== pedidoId) {
            return err("ANTICIPO_EL_PEDIDO_CAMBIO");
          }
          if (sobran.length > 0) return err("ANTICIPO_EL_PEDIDO_CAMBIO");
          if (respuesta !== undefined) {
            await tx.pedidosDePago.anotarRespuestaDeLaAplicacion(empresaId, {
              clave: entrada.clave,
              pagoId: pago.id,
              comprobanteId: entrada.comprobanteId,
              pedidoId: respuesta.pedidoId,
              esDelPedido: respuesta.esElPago,
              por: persona,
            });
          }
          await tx.auditoria.registrar({
            empresaId,
            actorPersonaId: persona,
            accion: "ANTICIPO_APLICADO_A_FACTURA",
            entidad: "pago_a_proveedor",
            entidadId: pago.id,
            despues: {
              comprobanteId: entrada.comprobanteId,
              importe: textoDeImporte(centavos),
              ...(respuesta === undefined
                ? {}
                : { pedidoId: respuesta.pedidoId, esElPagoDelPedido: respuesta.esElPago }),
            },
          });
          return ok({ yaExistia: false });
        },
      ),
    );
  };
}

export type EntradaDeDeshacerAplicacion = Readonly<{
  clave: string;
  pagoId: string;
  comprobanteId: string;
  /** Texto decimal en pesos; ausente = todo lo aplicado de ese pago contra ese comprobante. */
  importe?: string;
  motivo: string;
}>;

/**
 * Deshacer lo aplicado de un saldo a favor contra una factura o gasto (Compras CP-2a-2), con motivo obligatorio: lo aplicado vuelve a estar abierto y la deuda del comprobante sube. NO toca lo que el pago imputó al
 * pagarse (eso se deshace anulando el pago). Guard `comprobantes_de_proveedor.anular_pago` (anular una aplicación es anular: gerente y administrador). Repetición (`CLAVE_DE_IDEMPOTENCIA`): misma clave y mismo pedido,
 * `yaExistia` sin escribir; otro pedido, `CLAVE_REUTILIZADA`. Deshacer más de lo aplicado es `APLICACION_EXCEDE_LO_DISPONIBLE` (y la base no lo deja igual).
 */
export function armarDeshacerAplicacionDeAnticipo(dependencias: DependenciasDeCompras) {
  return async function deshacerAplicacionDeAnticipo(
    contexto: ContextoOperativo,
    entrada: EntradaDeDeshacerAplicacion,
  ): Promise<R<SalidaDeAplicar>> {
    const { empresaId } = contexto;
    if (contexto.personaId === null) return err("SIN_PERMISO");
    const persona = contexto.personaId;
    if (!esUuid(entrada.clave) || !esUuid(entrada.pagoId) || !esUuid(entrada.comprobanteId)) {
      return err("IDENTIFICADOR_INVALIDO");
    }
    const motivo = motivoDeAnulacionDesdeTexto(entrada.motivo);
    if (!motivo.ok) return motivo;
    let importe: string | null = null;
    if (entrada.importe !== undefined) {
      const centavos = typeof entrada.importe === "string" ? leerImporte(entrada.importe) : null;
      if (centavos === null || centavos <= 0n) return err("IMPORTE_DE_APLICACION_INVALIDO");
      importe = textoDeImporte(centavos);
    }
    return traducir(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeAplicar>> => {
          const permiso = await autorizar(tx, contexto, dependencias.reglas, [
            "comprobantes_de_proveedor.anular_pago",
          ]);
          if (!permiso.ok) return permiso;
          const dePago = await cargarElPago(tx, contexto, entrada.pagoId);
          if (!dePago.ok) return dePago;
          const { pago, retenciones, anulado } = dePago.valor;
          const previa = await dependencias.libroDeProveedores.deshacerAplicacion(tx, contexto, {
            clave: entrada.clave,
            pagoId: pago.id,
            retenciones,
            comprobanteId: entrada.comprobanteId,
            importe,
            soloRepeticion: true,
          });
          if (!previa.ok && previa.error === "CLAVE_REUTILIZADA") return err("CLAVE_REUTILIZADA");
          if (previa.ok && previa.valor.yaExistia) {
            const dentro = await alcanceDelPagoExistente(tx, contexto, dependencias, pago.id);
            return dentro.ok ? ok({ yaExistia: true }) : dentro;
          }
          if (anulado) return err("PAGO_YA_ANULADO");
          const deComprobante = await comprobanteParaOperar(
            tx,
            contexto,
            entrada.comprobanteId,
            pago.proveedorId,
          );
          if (!deComprobante.ok) return deComprobante;
          const centros = await dependencias.libroDeProveedores.centrosDeCostoDelPagoACuenta(
            tx,
            contexto,
            {
              pagoId: pago.id,
              retenciones,
            },
          );
          if (!centros.ok) return err(centros.error);
          const alcance = await exigirAlcanceDeLosCentros(tx, contexto, centros.valor);
          if (!alcance.ok) return alcance;
          const deshecho = await dependencias.libroDeProveedores.deshacerAplicacion(tx, contexto, {
            clave: entrada.clave,
            pagoId: pago.id,
            retenciones,
            comprobanteId: entrada.comprobanteId,
            importe,
          });
          if (!deshecho.ok) return err(deshecho.error);
          if (!deshecho.valor.yaExistia) {
            await tx.auditoria.registrar({
              empresaId,
              actorPersonaId: persona,
              accion: "APLICACION_DE_ANTICIPO_DESHECHA",
              entidad: "pago_a_proveedor",
              entidadId: pago.id,
              despues: { comprobanteId: entrada.comprobanteId, importe, motivo: motivo.valor },
            });
          }
          return ok({ yaExistia: deshecho.valor.yaExistia });
        },
      ),
    );
  };
}
