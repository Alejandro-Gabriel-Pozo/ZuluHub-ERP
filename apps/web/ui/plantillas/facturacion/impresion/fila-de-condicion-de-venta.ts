import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../../src/capacidades/vocabulario/vocabulario";
import { condicionDeVentaVisible } from "../condicion-de-venta";

/**
 * La fila «Condiciones de venta» del bloque del receptor, después de la condición frente al IVA (versión 7 del modelo de impresión; RG 1415 Anexo II B.e, DEC-FIS-045), con los textos del
 * catálogo y lo elegido separado por «, » en el orden de la lista de RCEL. Ninguna fila si el modelo no la trae (versiones 1 a 6 o comprobante
 * emitido antes de 0188): no se inventa. Aparte de `modelo-de-la-hoja.ts`, que está en el tope de 400 líneas. Chequeo: `test/web/impresion-mapeo.test.ts`.
 */
export const filaDeCondicionDeVenta = (
  d: DiccionarioResuelto,
  codigos: readonly string[] | undefined,
): readonly Readonly<{ rotulo: string; valor: string }>[] =>
  codigos === undefined || codigos.length === 0
    ? []
    : [
        {
          rotulo: texto(d, "fiscal.pantalla.condicion_de_venta"),
          valor: condicionDeVentaVisible(d, codigos),
        },
      ];
