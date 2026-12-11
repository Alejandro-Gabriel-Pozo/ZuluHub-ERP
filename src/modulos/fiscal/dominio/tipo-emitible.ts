import { esTipoDeComprobanteT } from "../../../primitivas/comprobante-fiscal/tipos-de-factura-t";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { esTipoDeComprobante, type TipoDeComprobante } from "./comprobante-emitido";

/**
 * Qué tipos de comprobante puede EMITIR hoy el facturador: los nueve de siempre (WSFE). La Factura T y sus notas (195, 196 y 197, WSCT; DEC-FIS-036) ya tienen su ficha (`primitivas/comprobante-fiscal/tipos-de-factura-t.ts`) y la base
 * las admite, pero NINGÚN camino las emite todavía: el adaptador de WSCT, el cálculo por ítem y el papel vienen en pasos siguientes. Hasta entonces una T que llegue a `fiscal` falla CERRADO con un error con nombre, no con un «tipo desconocido».
 * Cuando se construya la emisión de la T este archivo es el que se abre: el error `TIPO_T_NO_EMITIBLE_AUN` sale acá y en ningún otro lugar. Previene: que una T guardada o pedida cruce `fiscal` como si fuera A, B o C (letra, IVA, código de ARCA y servicio
 * equivocados). Chequeo: `tipo-emitible.test.ts` (cada tipo, con una T inyectada) y `persistencia/ayudas-de-repositorio.test.ts` (la lectura de una fila T falla con ese nombre) y `test/integracion/fiscal-sql.test.ts` (la base admite los tres tipos).
 */
export type ErrorDeTipoNoEmitible =
  | Readonly<{ codigo: "TIPO_T_NO_EMITIBLE_AUN" }>
  | Readonly<{ codigo: "TIPO_DE_COMPROBANTE_DESCONOCIDO" }>;

export function tipoEmitibleAhora(
  texto: string,
): Resultado<TipoDeComprobante, ErrorDeTipoNoEmitible> {
  if (esTipoDeComprobanteT(texto)) return err({ codigo: "TIPO_T_NO_EMITIBLE_AUN" });
  if (!esTipoDeComprobante(texto)) return err({ codigo: "TIPO_DE_COMPROBANTE_DESCONOCIDO" });
  return ok(texto);
}
