import { causaDelEnvio, type CausaDelEnvio } from "../modulos/compras/publico";
import { z } from "zod";
import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import { etiquetaDelPedido, lineaDelCambio } from "../modulos/compras/publico";
import { ok } from "../primitivas/resultado/resultado";
import type { DependenciasDeRespuesta } from "./a-respuesta";
import { identificador, leer } from "./entradas-de-facturacion-lectura";
import { accionDeCompras } from "./errores-de-compras";
import type { Web } from "./web";

/**
 * «Pedidos de pago»: la lista, el detalle y «Cerrar pedido». Ver pide `pedidos_de_pago.ver`, reenviar un rebotado `pedidos_de_pago.enviar` y cerrar `pedidos_de_pago.anular` (DEC-COM-205), con alcance sobre TODAS; los decide el caso de uso. Sale campo por campo:
 * nunca el token de respuesta ni el motivo interno de un envío fallido. Cerrar dos veces (doble toque, dos personas) devuelve lo ya cerrado. Chequeo: `test/integracion/compras-pedidos-web.test.ts`.
 */
export type DependenciasDePedidosDePagoWeb = Readonly<{
  casosDeUso: () => Pick<
    ReturnType<Web["casosDeUsoDeCompras"]>,
    | "cerrarPedidoDePago"
    | "reenviarPedidoDePago"
    | "marcarPedidoPorOtroMedio"
    | "enviarDatosDeTransferencia"
    | "reintentarAvisoDeCambio"
  >;
  consultas: () => Pick<
    ReturnType<Web["consultasDeCompras"]>,
    "listarPedidosDePago" | "obtenerPedidoDePago"
  >;
  respuesta: DependenciasDeRespuesta;
}>;

export type PedidoParaLaLista = Readonly<{
  pedidoId: string;
  /** `PP-000123`. */
  etiqueta: string;
  proveedor: string | null;
  total: string;
  registradoEn: string;
  correo: "ENVIADO" | "EN_COLA" | "FALLO" | "REBOTADO" | "SIN_ENVIAR" | "OTRO_MEDIO";
  numeroDeEnvio: number;
  paraResolver: boolean;
  anulado: boolean;
  cerrado: boolean;
}>;

export type PedidoParaLaFicha = PedidoParaLaLista &
  Readonly<{
    proveedorId: string;
    nota: string | null;
    motivoDeAnulacion: string | null;
    facturas: readonly Readonly<{
      comprobanteId: string;
      tipo: string | null;
      puntoDeVenta: number | null;
      numero: number | null;
      importe: string;
      pago: Readonly<{ pagado: string; pendiente: string }> | null;
    }>[];
    pagadas: Readonly<{ n: number; de: number }> | null;
    faltanLosDatos: boolean;
    actualizable: boolean;
    /** El primer renglón de cada aviso, con las mismas palabras del mail. */
    avisos: readonly Readonly<{
      avisoId: string;
      linea: string;
      estado: "ENVIADO" | "EN_COLA" | "FALLO";
    }>[];
    envios: readonly Readonly<{
      intento: number;
      enviado: boolean;
      registradoEn: string;
      /** Por qué no salió; `null` si salió o no quedó un motivo reconocible. */
      causa: CausaDelEnvio | null;
    }>[];
  }>;

type DeLaConsulta = Readonly<{
  pedidoId: string;
  numero: number;
  proveedorNombre: string | null;
  total: string;
  registradoEn: string;
  correo: "ENVIADO" | "EN_COLA" | "FALLO" | "REBOTADO" | "SIN_ENVIAR" | "OTRO_MEDIO";
  numeroDeEnvio: number;
  paraResolver: boolean;
  anulado: boolean;
  cerrado: boolean;
}>;

const aLaLista = (p: DeLaConsulta): PedidoParaLaLista => ({
  pedidoId: p.pedidoId,
  etiqueta: etiquetaDelPedido(p.numero),
  proveedor: p.proveedorNombre,
  total: p.total,
  registradoEn: p.registradoEn,
  correo: p.correo,
  numeroDeEnvio: p.numeroDeEnvio,
  paraResolver: p.paraResolver,
  anulado: p.anulado,
  cerrado: p.cerrado,
});

const forma = z.strictObject({ pedidoId: identificador });

export function listarLosPedidosDePago(
  d: DependenciasDePedidosDePagoWeb,
  contexto: ContextoOperativo,
): Promise<Respuesta<readonly PedidoParaLaLista[]>> {
  return accionDeCompras(
    d.respuesta,
    {},
    () => ok(null),
    () => d.consultas().listarPedidosDePago(contexto),
    (pedidos) => pedidos.map(aLaLista),
  );
}

export function fichaDelPedidoDePago(
  d: DependenciasDePedidosDePagoWeb,
  contexto: ContextoOperativo,
  pedidoId: string,
): Promise<Respuesta<PedidoParaLaFicha>> {
  return accionDeCompras(
    d.respuesta,
    { pedidoId },
    (crudo) => leer(forma, crudo),
    (entrada) => d.consultas().obtenerPedidoDePago(contexto, entrada),
    (p) => ({
      ...aLaLista(p),
      proveedorId: p.proveedorId,
      nota: p.nota,
      motivoDeAnulacion: p.motivoDeAnulacion,
      faltanLosDatos: p.faltanLosDatos,
      actualizable: p.actualizable,
      pagadas: p.pagadas,
      avisos: p.avisos.map((a) => ({
        avisoId: a.avisoId,
        estado: a.estado,
        linea: lineaDelCambio({
          tipo: a.tipo,
          numeroDeFactura:
            a.puntoDeVenta === null || a.numero === null
              ? null
              : `${String(a.puntoDeVenta).padStart(4, "0")}-${String(a.numero).padStart(8, "0")}`,
          importe: a.importe,
          nuevo: a.nuevo,
        }),
      })),
      facturas: p.facturas.map((f) => ({
        comprobanteId: f.comprobanteId,
        tipo: f.tipo,
        puntoDeVenta: f.puntoDeVenta,
        numero: f.numeroDeFactura,
        importe: f.importe,
        pago: f.pago,
      })),
      envios: p.envios.map((e) => ({
        intento: e.intento,
        enviado: e.resultado === "ENVIADO",
        registradoEn: e.registradoEn,
        causa: causaDelEnvio(e.motivo),
      })),
    }),
  );
}

export function cerrarElPedidoDePago(
  d: DependenciasDePedidosDePagoWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ yaEstaba: boolean }>>> {
  return accionDeCompras(
    d.respuesta,
    crudo,
    (entrada) => leer(forma, entrada),
    (entrada) => d.casosDeUso().cerrarPedidoDePago(contexto, entrada),
    (salida) => ({ yaEstaba: salida.yaExistia }),
  );
}

const formaDeReenviar = z.strictObject({
  pedidoId: identificador,
  numeroRebotado: z.number().int().min(1),
});

/** «Reenviar» un pedido rebotado. Repetirlo (doble toque, dos personas) no manda otro mail. */
export function reenviarElPedidoDePago(
  d: DependenciasDePedidosDePagoWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ yaEstaba: boolean }>>> {
  return accionDeCompras(
    d.respuesta,
    crudo,
    (entrada) => leer(formaDeReenviar, entrada),
    (entrada) => d.casosDeUso().reenviarPedidoDePago(contexto, entrada),
    (salida) => ({ yaEstaba: salida.yaExistia }),
  );
}

/** «Marcar enviado por otro medio» (DEC-COM-276). Tocar dos veces deja una sola marca. */
export function marcarElPedidoPorOtroMedio(
  d: DependenciasDePedidosDePagoWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ yaEstaba: boolean }>>> {
  return accionDeCompras(
    d.respuesta,
    crudo,
    (entrada) => leer(z.strictObject({ pedidoId: identificador }), entrada),
    (entrada) => d.casosDeUso().marcarPedidoPorOtroMedio(contexto, entrada),
    (salida) => ({ yaEstaba: salida.yaExistia }),
  );
}

/** «Enviar los datos de transferencia» de un pedido que salió con «CBU pendiente». Repetirlo no manda otro mail. */
export function enviarLosDatosDeTransferencia(
  d: DependenciasDePedidosDePagoWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ yaEstaba: boolean }>>> {
  return accionDeCompras(
    d.respuesta,
    crudo,
    (entrada) => leer(forma, entrada),
    (entrada) => d.casosDeUso().enviarDatosDeTransferencia(contexto, entrada),
    (salida) => ({ yaEstaba: salida.yaExistia }),
  );
}

const formaDeReintentarAviso = z.strictObject({ avisoId: identificador });

export function reintentarElAviso(
  d: DependenciasDePedidosDePagoWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ yaEstaba: boolean }>>> {
  return accionDeCompras(
    d.respuesta,
    crudo,
    (entrada) => leer(formaDeReintentarAviso, entrada),
    (entrada) => d.casosDeUso().reintentarAvisoDeCambio(contexto, entrada),
    (salida) => ({ yaEstaba: salida.yaExistia }),
  );
}
