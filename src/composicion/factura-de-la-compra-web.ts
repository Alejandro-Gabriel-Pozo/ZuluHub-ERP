import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type { DependenciasDeRespuesta } from "./a-respuesta";
import { entradaDeCargarLaFactura } from "./entradas-de-factura-de-la-compra";
import { accionDeCompras } from "./errores-de-compras";
import type { Web } from "./web";

/**
 * «Cargar factura» sobre una compra ya recibida: la web solo arma el pedido del caso de uso `cargarLaFacturaDeLaCompra`, que trae el permiso, el alcance, el nivel, la idempotencia y la transacción. La empresa y la persona salen del
 * contexto; los errores de negocio salen como el genérico (o el pedido del motivo de la diferencia). Chequeo: `test/integracion/compras-factura-sobre-compra.test.ts`.
 */
export type DependenciasDeFacturaDeLaCompraWeb = Readonly<{
  casosDeUso: () => Pick<ReturnType<Web["casosDeUsoDeCompras"]>, "cargarLaFacturaDeLaCompra">;
  respuesta: DependenciasDeRespuesta;
}>;

export type FacturaCargadaParaLaPantalla = Readonly<{
  comprobanteId: string;
  /** `true`: era la misma carga de un envío anterior (doble toque, reintento). */
  yaExistia: boolean;
}>;

export function cargarLaFacturaDeLaCompra(
  d: DependenciasDeFacturaDeLaCompraWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<FacturaCargadaParaLaPantalla>> {
  return accionDeCompras(
    d.respuesta,
    crudo,
    entradaDeCargarLaFactura,
    (entrada) => d.casosDeUso().cargarLaFacturaDeLaCompra(contexto, entrada),
    (salida) => ({ comprobanteId: salida.comprobanteId, yaExistia: salida.yaExistia }),
  );
}
