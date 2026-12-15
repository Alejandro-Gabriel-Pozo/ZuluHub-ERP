import type { LetraDeComprobante } from "./comprobante-emitido";
import { esCondicionDeIva, type CondicionIva } from "./emisor";

/**
 * Las letras que un emisor puede emitir según su condición frente al IVA (la misma regla que `letraParaFactura` aplica al elegir una sola letra): responsable inscripto, A y B;
 * monotributo y exento, solo C (el exento es NO VERIFICADO, pregunta C7 del contador). Una condición que no es una de las tres no emite ninguna: quien llama falla cerrado.
 * La usa «Comprobantes de venta cargados» para validar la letra de lo que la persona transcribe del papel, sin copiar la regla.
 */
export function letrasQuePuedeEmitir(condicion: CondicionIva): readonly LetraDeComprobante[] {
  return condicion === "RESPONSABLE_INSCRIPTO" ? ["A", "B"] : ["C"];
}

/** La condición guardada en la base, si es una de las tres; `null` si no (fail closed). */
export function letrasQuePuedeEmitirDeTexto(
  condicion: string | null,
): readonly LetraDeComprobante[] | null {
  return condicion !== null && esCondicionDeIva(condicion) ? letrasQuePuedeEmitir(condicion) : null;
}
