import type { ErrorDeDevolucion } from "../modulos/compras/publico";
import { esDevolucionEnCaja } from "./devolucion-en-caja-web";
import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type { DependenciasDeRespuesta } from "./a-respuesta";
import {
  entradaDeAnticipo,
  entradaDeAnularPagoACuenta,
  entradaDeAnularRetencion,
  entradaDeAplicarAnticipo,
  entradaDeComprobanteDeLaCuenta,
  entradaDeDeshacerAplicacion,
  entradaDeCompletarDatos,
  entradaDePagoACuenta,
  entradaDeProveedorDeLaCuenta,
  entradaDeRetencionesIncompletas,
} from "./entradas-de-cuenta-del-proveedor";
import { accionDeCompras } from "./errores-de-compras";
import type { Web } from "./web";

import { etiquetaDelPedido } from "../modulos/compras/publico";
/**
 * La cuenta del proveedor para la pantalla (Compras CP-2c-1; maqueta `pago-a-cuenta-y-retenciones.html`): «Pagar a cuenta», «Registrar anticipo» y anular un pago o una retención, más lo que esas pantallas leen (los pagos del proveedor y
 * sus facturas abiertas). Son ESCRITURAS: el permiso (`comprobantes_de_proveedor.pagar` y `.anular_pago`), el alcance de sucursal, la transacción, la auditoría, el egreso de caja y la repetición los resuelve el caso de uso (el servidor,
 * no la pantalla); esta capa solo lee el pedido con lista de permitidos y traduce el resultado.
 *  - **Repetido no es error**: la misma clave y el mismo contenido devuelven lo hecho (`yaExistia`), también después de anular; la pantalla lo muestra como éxito. La misma clave con otro contenido es el genérico.
 *  - Todo rechazo del servidor sale con el genérico de compras, sin texto por motivo.
 * La empresa y quién actúa salen de la sesión, nunca del pedido. Nada de dinero sale como `number`. Chequeo: `test/integracion/compras-cuenta-web.test.ts`.
 */

export type DependenciasDeCuentaDelProveedorWeb = Readonly<{
  casosDeUso: () => Pick<
    ReturnType<Web["casosDeUsoDeCompras"]>,
    | "declararPagoACuenta"
    | "registrarAnticipoAProveedor"
    | "anularPagoACuenta"
    | "anularRetencionDePago"
    | "completarDatosDeRetencion"
    | "aplicarAnticipoAFactura"
    | "deshacerAplicacionDeAnticipo"
  >;
  consultas: () => Pick<
    ReturnType<Web["consultasDeCompras"]>,
    | "pagosDeUnProveedor"
    | "facturasAbiertasDelProveedor"
    | "retencionesConDatosIncompletos"
    | "anticiposSinFacturaAplicada"
    | "aplicacionesAlComprobante"
    | "pedidosActivosDeLasFacturas"
  >;
  respuesta: DependenciasDeRespuesta;
}>;

export type PagoACuentaParaLaPantalla = Readonly<{
  pagoId: string;
  /** `true`: era el mismo pedido de un envío anterior (doble toque, reintento): no se escribió ni se auditó nada de nuevo. */
  yaExistia: boolean;
  /** Lo que quedó a favor del proveedor (texto decimal en pesos). */
  excedente: string;
}>;

export function pagarACuenta(
  d: DependenciasDeCuentaDelProveedorWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<PagoACuentaParaLaPantalla>> {
  return accionDeCompras(
    d.respuesta,
    crudo,
    entradaDePagoACuenta,
    (entrada) => d.casosDeUso().declararPagoACuenta(contexto, entrada as never),
    (s) => ({ pagoId: s.pagoId, yaExistia: s.yaExistia, excedente: s.excedente }),
  );
}

export function registrarUnAnticipo(
  d: DependenciasDeCuentaDelProveedorWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<PagoACuentaParaLaPantalla>> {
  return accionDeCompras(
    d.respuesta,
    crudo,
    entradaDeAnticipo,
    (entrada) => d.casosDeUso().registrarAnticipoAProveedor(contexto, entrada as never),
    (s) => ({ pagoId: s.pagoId, yaExistia: s.yaExistia, excedente: s.excedente }),
  );
}

export type AnulacionParaLaPantalla = Readonly<{ yaExistia: boolean }>;

export function anularUnPagoACuenta(
  d: DependenciasDeCuentaDelProveedorWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
  /** El rechazo que pide elegir una caja, para que quien llama arme la elección. */
  alPedirDevolucion?: (rechazo: ErrorDeDevolucion) => void,
): Promise<Respuesta<AnulacionParaLaPantalla>> {
  return accionDeCompras(
    d.respuesta,
    crudo,
    entradaDeAnularPagoACuenta,
    async (entrada) => {
      const r = await d.casosDeUso().anularPagoACuenta(contexto, entrada);
      if (!r.ok && esDevolucionEnCaja(r.error)) alPedirDevolucion?.(r.error);
      return r;
    },
    (s) => ({ yaExistia: s.yaExistia }),
  );
}

export function anularUnaRetencion(
  d: DependenciasDeCuentaDelProveedorWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<AnulacionParaLaPantalla>> {
  return accionDeCompras(
    d.respuesta,
    crudo,
    entradaDeAnularRetencion,
    (entrada) => d.casosDeUso().anularRetencionDePago(contexto, entrada),
    (s) => ({ yaExistia: s.yaExistia }),
  );
}

export type LoDeLaCuentaParaLaPantalla = Readonly<{
  pagos: Awaited<
    ReturnType<ReturnType<DependenciasDeCuentaDelProveedorWeb["consultas"]>["pagosDeUnProveedor"]>
  > extends infer R
    ? R extends Readonly<{ ok: true; valor: infer V }>
      ? V
      : never
    : never;
  anticipos: Awaited<
    ReturnType<
      ReturnType<DependenciasDeCuentaDelProveedorWeb["consultas"]>["anticiposSinFacturaAplicada"]
    >
  > extends infer R
    ? R extends Readonly<{ ok: true; valor: infer V }>
      ? V
      : never
    : never;
  facturas: Awaited<
    ReturnType<
      ReturnType<DependenciasDeCuentaDelProveedorWeb["consultas"]>["facturasAbiertasDelProveedor"]
    >
  > extends infer R
    ? R extends Readonly<{ ok: true; valor: infer V }>
      ? V
      : never
    : never;
  pedidos: readonly Readonly<{
    pedidoId: string;
    etiqueta: string;
    comprobanteIds: readonly string[];
  }>[];
}>;

const pedidoParaPreguntar = (x: {
  pedidoId: string;
  numero: number;
  comprobanteIds: readonly string[];
}) => ({
  pedidoId: x.pedidoId,
  etiqueta: etiquetaDelPedido(x.numero),
  comprobanteIds: x.comprobanteIds,
});

/** Los pagos del proveedor y sus facturas abiertas, para la ficha. Una lectura: no escribe. Con alcance menor que TODAS o sin permiso, el genérico. */
export function cargarLaCuentaDelProveedor(
  d: DependenciasDeCuentaDelProveedorWeb,
  contexto: ContextoOperativo,
  proveedorId: string,
): Promise<Respuesta<LoDeLaCuentaParaLaPantalla>> {
  return accionDeCompras(
    d.respuesta,
    { proveedorId },
    entradaDeProveedorDeLaCuenta,
    async (entrada) => {
      const pagos = await d.consultas().pagosDeUnProveedor(contexto, entrada);
      if (!pagos.ok) return pagos;
      const facturas = await d.consultas().facturasAbiertasDelProveedor(contexto, entrada);
      if (!facturas.ok) return facturas;
      const pedidos = await d.consultas().pedidosActivosDeLasFacturas(contexto, {
        comprobanteIds: facturas.valor.map((f) => f.comprobanteId),
      });
      if (!pedidos.ok) return pedidos;
      const anticipos = await d.consultas().anticiposSinFacturaAplicada(contexto, entrada);
      if (!anticipos.ok) return anticipos;
      return {
        ok: true as const,
        valor: {
          pagos: pagos.valor,
          facturas: facturas.valor,
          pedidos: pedidos.valor.map(pedidoParaPreguntar),
          anticipos: anticipos.valor,
        },
      };
    },
    (s) => s as LoDeLaCuentaParaLaPantalla,
  );
}

export type CompletarDatosParaLaPantalla = Readonly<{
  /** `true`: era el mismo pedido de un envío anterior (doble toque, reintento). */
  yaExistia: boolean;
}>;

/**
 * «Completar datos» de una retención: agrega una versión de datos (nunca cambia tipo ni importe). Con la versión que vio quien completa: si otra persona completó antes, el servidor rechaza (el genérico) y la pantalla recarga
 * lo vigente. El motivo solo se pide si se pisa un dato ya informado. Repetido es éxito (`yaExistia`).
 */
export function completarLosDatosDeUnaRetencion(
  d: DependenciasDeCuentaDelProveedorWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<CompletarDatosParaLaPantalla>> {
  return accionDeCompras(
    d.respuesta,
    crudo,
    entradaDeCompletarDatos,
    (entrada) => d.casosDeUso().completarDatosDeRetencion(contexto, entrada),
    (s) => ({ yaExistia: s.yaExistia }),
  );
}

type Retenciones = Awaited<
  ReturnType<
    ReturnType<DependenciasDeCuentaDelProveedorWeb["consultas"]>["retencionesConDatosIncompletos"]
  >
>;
export type RetencionesIncompletasParaLaPantalla = Retenciones extends infer R
  ? R extends Readonly<{ ok: true; valor: infer V }>
    ? V
    : never
  : never;

/** El listado de retenciones con datos incompletos de un período, para la pantalla. Una lectura: no escribe. Con alcance menor que TODAS o sin permiso, el genérico. */
export function retencionesConDatosIncompletos(
  d: DependenciasDeCuentaDelProveedorWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<RetencionesIncompletasParaLaPantalla>> {
  return accionDeCompras(
    d.respuesta,
    crudo,
    entradaDeRetencionesIncompletas,
    (entrada) => d.consultas().retencionesConDatosIncompletos(contexto, entrada),
    (s) => s,
  );
}

/** Aplicar un anticipo contra una factura o un gasto. Una escritura: permiso, alcance, transacción, auditoría y repetición los resuelve el caso de uso. Repetido es éxito (`yaExistia`). */
export function aplicarUnAnticipo(
  d: DependenciasDeCuentaDelProveedorWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<AnulacionParaLaPantalla>> {
  return accionDeCompras(
    d.respuesta,
    crudo,
    entradaDeAplicarAnticipo,
    (entrada) => d.casosDeUso().aplicarAnticipoAFactura(contexto, entrada),
    (s) => ({ yaExistia: s.yaExistia }),
  );
}

/** Deshacer lo aplicado de un anticipo contra un comprobante, con motivo. Repetido es éxito (`yaExistia`). */
export function deshacerUnaAplicacion(
  d: DependenciasDeCuentaDelProveedorWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<AnulacionParaLaPantalla>> {
  return accionDeCompras(
    d.respuesta,
    crudo,
    entradaDeDeshacerAplicacion,
    (entrada) => {
      const { importe, ...resto } = entrada;
      return d
        .casosDeUso()
        .deshacerAplicacionDeAnticipo(
          contexto,
          importe === undefined ? resto : { ...resto, importe },
        );
    },
    (s) => ({ yaExistia: s.yaExistia }),
  );
}

type RDeConsulta<K extends "anticiposSinFacturaAplicada" | "aplicacionesAlComprobante"> =
  Awaited<
    ReturnType<ReturnType<DependenciasDeCuentaDelProveedorWeb["consultas"]>[K]>
  > extends infer R
    ? R extends Readonly<{ ok: true; valor: infer V }>
      ? V
      : never
    : never;
export type AnticiposParaLaPantalla = RDeConsulta<"anticiposSinFacturaAplicada">;
export type AplicacionesDelComprobanteParaLaPantalla = RDeConsulta<"aplicacionesAlComprobante">;

/**
 * Lo que necesita el detalle de una factura o un gasto para «Aplicar anticipo» y «Deshacer aplicación»: lo aplicado, lo que falta pagar y los anticipos del proveedor con algo sin aplicar. Una lectura: no escribe. Sin permiso, con
 * alcance menor que todas las sucursales o con un comprobante que no es de la empresa, el genérico (no se distingue).
 */
export function cargarLosAnticiposDelComprobante(
  d: DependenciasDeCuentaDelProveedorWeb,
  contexto: ContextoOperativo,
  comprobanteId: string,
): Promise<
  Respuesta<
    Readonly<{
      aplicaciones: AplicacionesDelComprobanteParaLaPantalla;
      anticipos: AnticiposParaLaPantalla;
      /** El pedido activo del comprobante, si tiene, para preguntar al aplicar. */
      pedidos: LoDeLaCuentaParaLaPantalla["pedidos"];
    }>
  >
> {
  return accionDeCompras(
    d.respuesta,
    { comprobanteId },
    entradaDeComprobanteDeLaCuenta,
    async (entrada) => {
      const aplicaciones = await d.consultas().aplicacionesAlComprobante(contexto, entrada);
      if (!aplicaciones.ok) return aplicaciones;
      const anticipos = await d
        .consultas()
        .anticiposSinFacturaAplicada(contexto, { proveedorId: aplicaciones.valor.proveedorId });
      if (!anticipos.ok) return anticipos;
      // Sin poder leer los pedidos no se ofrece la pregunta y el servidor rechaza aplicar a una factura pedida.
      const pedidos = await d
        .consultas()
        .pedidosActivosDeLasFacturas(contexto, { comprobanteIds: [comprobanteId] });
      return {
        ok: true as const,
        valor: {
          aplicaciones: aplicaciones.valor,
          anticipos: anticipos.valor,
          pedidos: pedidos.ok ? pedidos.valor.map(pedidoParaPreguntar) : [],
        },
      };
    },
    (s) => s as never,
  );
}
