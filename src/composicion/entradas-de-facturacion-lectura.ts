import { z } from "zod";
import { ErrorDeValor } from "../primitivas/cantidad/errores";
import { err, ok, type Resultado } from "../primitivas/resultado/resultado";
import { fechaCivilDesdeTexto, type FechaCivil } from "../primitivas/tiempo/fecha-civil";

/**
 * Cómo se lee un pedido de la web: las formas de campo que comparten las fronteras, el error de forma con su campo y la conversión con las
 * primitivas. No importa ningún módulo de negocio, y cada frontera lo importa de acá: pasar por `entradas-de-facturacion.ts` cargaba todo fiscal en
 * pantallas y pruebas que no lo usan (chequeo: `test/arquitectura/alcance-de-archivos-real.test.ts`). Un dato que no tiene la forma sale como
 * `FISCAL_DATOS_INVALIDOS` con el campo, nunca con el texto del esquema ni el valor recibido.
 */

export type ErrorDeEntrada = Readonly<{
  codigo:
    | "FISCAL_DATOS_INVALIDOS"
    | "FISCAL_MOTIVO_INVALIDO"
    // Lo arma `entradas-de-configuracion-fiscal.ts` para sus pantallas (D-67).
    | "FISCAL_CONFIGURACION_DATOS_INVALIDOS";
  campo?: string;
}>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const identificador = z.string().regex(UUID);
/** La forma canónica la comprueba la primitiva; acá solo se acota el largo de lo que se lee. */
// fuente-unica: ajeno — cota de forma de la frontera sobre el texto sin interpretar; no es el largo de ningún dato
export const decimal = z.string().max(40);
/** Texto de formulario: la forma (que sea texto y no sea enorme); el largo y el contenido válidos los decide el dominio. */
export const texto = z.string().max(1000);
/** Un entero que un formulario manda como número o como texto de dígitos (nunca `"3.5"`, `"1e3"` ni `"-1"`). */
export const entero = z
  .union([
    z.number(),
    z
      .string()
      .regex(/^\d{1,10}$/)
      .transform(Number),
  ])
  .pipe(z.number().int().min(0).max(2_147_483_647));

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
