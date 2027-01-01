import { z } from "zod";
import { ok, type Resultado } from "../primitivas/resultado/resultado";
import { vencimientoDeLaOrden } from "./entradas-de-cierre-de-orden";
import {
  decimal,
  identificador,
  leer,
  type ErrorDeEntrada,
} from "./entradas-de-facturacion-lectura";

/**
 * La frontera de «Abrir orden» (nueva orden de producción): de lo que manda el navegador a lo que recibe la composición. Pura: sin servidor. La empresa, la persona, la sucursal, el depósito y la unidad NO
 * se leen del pedido (los pone el servidor); el producto viaja como id y se valida contra lo que el servidor ofrece. Solo la FORMA de la cantidad (texto decimal) se mira acá; que sea mayor que cero
 * y entre en cuatro decimales lo decide el caso de uso. `clave` es el UUID que fija la página al armar el formulario (la idempotencia del alta); `confirmar` es «Producir igual» (solo `"1"`).
 * Previene: un id con forma inválida que llega al `::uuid` de la base y una cantidad que se cuela como número. Chequeo: `entradas-de-nueva-orden.test.ts`.
 */
const formaDeNuevaOrden = z
  .object({
    clave: identificador,
    productoId: identificador,
    cantidad: decimal,
    vence: vencimientoDeLaOrden,
    confirmar: z.enum(["", "1"]).optional(),
    // Conciliar al reponer (PRO-1): lo que quedó de la tanda anterior, en la unidad del producto, o «No sé» (`noSe` = «1»). Nunca las dos a la vez; ninguna de las dos es «sin responder» (el caso de uso lo trata como «No sé»).
    cuantoQueda: decimal.optional(),
    noSe: z.enum(["", "1"]).optional(),
  })
  .refine((f) => !(f.noSe === "1" && f.cuantoQueda !== undefined && f.cuantoQueda.trim() !== ""), {
    path: ["cuantoQueda"],
  });

export type EntradaWebDeNuevaOrden = Readonly<{
  clave: string;
  productoId: string;
  cantidad: string;
  /** `AAAA-MM-DD`, o `null` si no se cargó (lo exige un artículo con control de vencimiento: lo decide el caso de uso). */
  vence: string | null;
  /** La persona vio el aviso «va a quedar en negativo» y eligió «Producir igual» (solo sirve con el nivel AVISAR). */
  confirmar: boolean;
  /** Lo que respondió a «¿cuántos quedan?»: la cantidad (texto, el 0 incluido) o «No sé»; `null` si no respondió. La unidad la pone el servidor (la del producto). */
  respuestaDeConciliacion:
    Readonly<{ tipo: "CONTADO"; cantidad: string }> | Readonly<{ tipo: "NO_SE" }> | null;
}>;

export function entradaDeNuevaOrden(
  crudo: unknown,
): Resultado<EntradaWebDeNuevaOrden, ErrorDeEntrada> {
  const forma = leer(formaDeNuevaOrden, crudo);
  if (!forma.ok) return forma;
  const { vence, confirmar, cuantoQueda, noSe, ...resto } = forma.valor;
  const cantidad = cuantoQueda === undefined ? "" : cuantoQueda.trim();
  return ok({
    ...resto,
    vence: vence === undefined || vence === "" ? null : vence,
    confirmar: confirmar === "1",
    respuestaDeConciliacion:
      noSe === "1" ? { tipo: "NO_SE" } : cantidad === "" ? null : { tipo: "CONTADO", cantidad },
  });
}
