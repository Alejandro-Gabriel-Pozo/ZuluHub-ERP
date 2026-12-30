import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type { DependenciasDeRespuesta } from "./a-respuesta";
import { entradaDeCorregirElCosto, entradaDeTomarElCosto } from "./entradas-de-facturas";
import { accionDeCompras } from "./errores-de-compras";
import type { Web } from "./web";

/** El costo de lo recibido en una recepción separada, desde la ficha de la factura: tomarlo y corregirlo. */
export type DependenciasDeCostoDeLoRecibidoWeb = Readonly<{
  casosDeUso: () => Pick<
    ReturnType<Web["casosDeUsoDeCompras"]>,
    "tomarElCosto" | "corregirCostoRecibido"
  >;
  respuesta: DependenciasDeRespuesta;
}>;

export type CostoTomadoParaLaPantalla = Readonly<{
  recepcionId: string;
  linea: number;
  /** `true`: era el mismo envío de un toque anterior (doble toque, reintento): no se escribió, ni se ajustó el stock, ni se auditó nada de nuevo. */
  yaExistia: boolean;
}>;

/**
 * «Tomar el costo de la factura»: toma el precio neto de la línea de la factura que cubre toda la línea recibida y completa su costo (`tomarElCosto`, una transacción: la corrección del precio, el
 * ajuste del promedio del stock y la auditoría). Solo gerente o administrador (`compras.corregir` y `stock.ajustar`) con alcance sobre la sucursal de la recepción. El pedido lleva solo la clave del
 * envío, la recepción y la línea: el precio y el motivo los decide el servidor. Tocar dos veces deja una; todo rechazo sale como el genérico.
 */
export function tomarElCostoDeLaFactura(
  d: DependenciasDeCostoDeLoRecibidoWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<CostoTomadoParaLaPantalla>> {
  return accionDeCompras(
    d.respuesta,
    crudo,
    entradaDeTomarElCosto,
    (entrada) => d.casosDeUso().tomarElCosto(contexto, entrada),
    (salida) => ({
      recepcionId: salida.recepcionId,
      linea: salida.linea,
      yaExistia: salida.yaExistia,
    }),
  );
}

/**
 * «Corregir» el costo que una línea recibida tomó de la factura (`corregirCostoRecibido`, una transacción: la corrección, el ajuste del promedio del stock y la auditoría). Mismos permisos y misma
 * sucursal que tomarlo; dos personas a la vez dejan una (la otra recibe el genérico y vuelve a mirar).
 */
export function corregirElCostoDeLoRecibido(
  d: DependenciasDeCostoDeLoRecibidoWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<CostoTomadoParaLaPantalla>> {
  return accionDeCompras(
    d.respuesta,
    crudo,
    entradaDeCorregirElCosto,
    (entrada) => d.casosDeUso().corregirCostoRecibido(contexto, entrada),
    (salida) => ({
      recepcionId: salida.recepcionId,
      linea: salida.linea,
      yaExistia: salida.yaExistia,
    }),
  );
}
