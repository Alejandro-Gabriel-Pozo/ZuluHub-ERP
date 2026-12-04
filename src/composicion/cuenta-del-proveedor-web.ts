import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type { DependenciasDeRespuesta } from "./a-respuesta";
import {
  entradaDeAnticipo,
  entradaDeAnularPagoACuenta,
  entradaDeAnularRetencion,
  entradaDePagoACuenta,
  entradaDeProveedorDeLaCuenta,
} from "./entradas-de-cuenta-del-proveedor";
import { accionDeCompras } from "./errores-de-compras";
import type { Web } from "./web";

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
  >;
  consultas: () => Pick<
    ReturnType<Web["consultasDeCompras"]>,
    "pagosDeUnProveedor" | "facturasAbiertasDelProveedor"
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
): Promise<Respuesta<AnulacionParaLaPantalla>> {
  return accionDeCompras(
    d.respuesta,
    crudo,
    entradaDeAnularPagoACuenta,
    (entrada) => d.casosDeUso().anularPagoACuenta(contexto, entrada),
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
  facturas: Awaited<
    ReturnType<
      ReturnType<DependenciasDeCuentaDelProveedorWeb["consultas"]>["facturasAbiertasDelProveedor"]
    >
  > extends infer R
    ? R extends Readonly<{ ok: true; valor: infer V }>
      ? V
      : never
    : never;
}>;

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
      return { ok: true as const, valor: { pagos: pagos.valor, facturas: facturas.valor } };
    },
    (s) => s as LoDeLaCuentaParaLaPantalla,
  );
}
