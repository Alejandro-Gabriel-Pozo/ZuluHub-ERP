import type { z } from "zod";
import { ErrorDeValor } from "../primitivas/cantidad/errores";
import { err, ok, type Resultado } from "../primitivas/resultado/resultado";
import { fechaCivilDesdeTexto, type FechaCivil } from "../primitivas/tiempo/fecha-civil";

/**
 * Cómo se lee un pedido de las acciones de facturación (`entradas-de-facturacion.ts`, que reexporta `leer` y `ErrorDeEntrada`): el error de forma con
 * su campo y la conversión con las primitivas. Vive aparte para que `entradas-de-facturacion.ts` quede bajo el tope de 400 líneas; solo cambió de
 * archivo. Un dato que no tiene la forma sale como `FISCAL_DATOS_INVALIDOS` con el campo, nunca con el texto del esquema ni el valor recibido.
 */

export type ErrorDeEntrada = Readonly<{
  codigo:
    | "FISCAL_DATOS_INVALIDOS"
    | "FISCAL_MOTIVO_INVALIDO"
    // Lo arma `entradas-de-configuracion-fiscal.ts` para sus pantallas (D-67).
    | "FISCAL_CONFIGURACION_DATOS_INVALIDOS";
  campo?: string;
}>;

/** El nombre de campo de la ruta del primer problema del esquema: `renglones.1.cantidad` → `renglon2.cantidad`. */
function campoDe(ruta: readonly PropertyKey[]): string | undefined {
  const partes: string[] = [];
  for (const [indice, parte] of ruta.entries()) {
    if (typeof parte === "number") {
      if (ruta[indice - 1] === "renglones") partes[partes.length - 1] = `renglon${parte + 1}`;
      continue;
    }
    if (typeof parte === "string") partes.push(parte);
  }
  return partes.length === 0 ? undefined : partes.join(".");
}

const invalida = (campo?: string): ErrorDeEntrada =>
  campo === undefined
    ? { codigo: "FISCAL_DATOS_INVALIDOS" }
    : { codigo: "FISCAL_DATOS_INVALIDOS", campo };

export function leer<S extends z.ZodType>(
  forma: S,
  crudo: unknown,
): Resultado<z.output<S>, ErrorDeEntrada> {
  const analizado = forma.safeParse(crudo);
  if (analizado.success) return ok(analizado.data);
  return err(invalida(campoDe(analizado.error.issues[0]?.path ?? [])));
}

/** Convierte un texto con una primitiva; un valor que ella rechaza es un dato inválido de ESE campo. */
export function convertir<T>(campo: string, conversion: () => T): Resultado<T, ErrorDeEntrada> {
  try {
    return ok(conversion());
  } catch (error) {
    if (error instanceof ErrorDeValor) return err(invalida(campo));
    throw error;
  }
}

export function aFecha(campo: string, texto: string): Resultado<FechaCivil, ErrorDeEntrada> {
  const f = fechaCivilDesdeTexto(texto);
  return f.ok ? ok(f.valor) : err(invalida(campo));
}
