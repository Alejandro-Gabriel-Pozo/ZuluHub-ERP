import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

/**
 * `desdeElLibro` (DEC-CCL-013, DEC-CAJ-126) saltea el control que impide tocar desde Caja el ingreso de una cuenta corriente, y ni Caja ni la base pueden comprobar que quien lo pide
 * de verdad ajustó la cuenta. Quien lo pase en `true` TIENE QUE ajustar la cuenta del cliente en la MISMA transacción; sumarlo a la lista exige la decisión de Padre.
 * Previene: que un módulo nuevo lo use sin que nadie lo decida y deje la caja y la cuenta del cliente descuadradas.
 *
 * Cuenta toda propiedad `desdeElLibro` cuyo valor no sea el literal `false` (así también cuentan una variable, una expresión y la forma abreviada `{ desdeElLibro }`).
 * LÍMITES que no ve: una clave calculada (`{ [clave]: true }`), una asignación posterior (`opciones.desdeElLibro = true`, que el `Readonly` del tipo no deja compilar) y las aplicaciones web, que no llegan a Caja sin pasar por `src/`.
 */
const RAIZ = join(import.meta.dirname, "../..");

/** Archivo → cuántas veces. Lista exacta: sobrar también falla. */
const PERMITIDOS: Readonly<Record<string, number>> = {
  // Anular una cobranza a cuenta (T1b): anula el ingreso y espeja el libro en la misma transacción. Para DEVOLVER no hay ninguno.
  "src/composicion/caja-para-cuenta-corriente.ts": 1,
  // Anular una seña (T7a): anula el ingreso y espeja la seña en el libro en la misma transacción, con los permisos reales de la persona (decisión de Padre 29/12, con DEC-RES-125 y 126).
  "src/composicion/anulacion-de-cobro-de-reservas.ts": 1,
  // Devolver una seña: saca la plata y deja el cargo imputado a la seña en la misma transacción (decisión de Padre 29/12, con DEC-RES-125).
  "src/composicion/devolucion-de-cobro-de-reservas.ts": 1,
};

function usos(ruta: string, texto: string): number {
  let cuenta = 0;
  const nombre = (n: ts.PropertyName) =>
    ts.isIdentifier(n) || ts.isStringLiteral(n) ? n.text : null;
  const visitar = (n: ts.Node): void => {
    if (ts.isPropertyAssignment(n) && nombre(n.name) === "desdeElLibro") {
      if (n.initializer.kind !== ts.SyntaxKind.FalseKeyword) cuenta += 1;
    } else if (ts.isShorthandPropertyAssignment(n) && n.name.text === "desdeElLibro") {
      cuenta += 1;
    }
    ts.forEachChild(n, visitar);
  };
  visitar(ts.createSourceFile(ruta, texto, ts.ScriptTarget.Latest, true));
  return cuenta;
}

function fueraDeLaLista(fuentes: ReadonlyMap<string, string>): Record<string, number> {
  const hallado: Record<string, number> = {};
  for (const [ruta, texto] of fuentes) {
    const n = usos(ruta, texto);
    if (n > 0) hallado[ruta] = n;
  }
  return hallado;
}

const fuentesDeSrc = new Map(
  globSync("src/**/*.{ts,tsx}", { cwd: RAIZ })
    .map((r) => r.replaceAll("\\", "/"))
    .filter((r) => !/\.test\.tsx?$/.test(r))
    .map((r) => [r, readFileSync(join(RAIZ, r), "utf8")] as const),
);

describe("`desdeElLibro` solo donde se decidió", () => {
  it("en `src/` aparece exactamente en la lista de permitidos", () => {
    expect(fueraDeLaLista(fuentesDeSrc)).toEqual(PERMITIDOS);
  });

  it.each([
    ["el literal", "f(tx, { desdeElLibro: true });"],
    ["una variable", "f(tx, { desdeElLibro: si });"],
    ["la forma abreviada", "f(tx, { desdeElLibro });"],
    ["la clave entre comillas", 'f(tx, { "desdeElLibro": true });'],
  ])("violación inyectada · %s en un archivo que no está en la lista falla", (_caso, texto) => {
    const conViolacion = new Map(fuentesDeSrc).set("src/composicion/inventado.ts", texto);
    expect(fueraDeLaLista(conViolacion)).not.toEqual(PERMITIDOS);
  });

  it("violación inyectada · un segundo uso en el archivo permitido también falla", () => {
    const ruta = "src/composicion/caja-para-cuenta-corriente.ts";
    const conViolacion = new Map(fuentesDeSrc).set(
      ruta,
      `${fuentesDeSrc.get(ruta) ?? ""}\nf(tx, { desdeElLibro: true });\n`,
    );
    expect(fueraDeLaLista(conViolacion)).not.toEqual(PERMITIDOS);
  });

  it("no-casos: `false`, el tipo y la lectura no cuentan", () => {
    expect(
      usos(
        "a.ts",
        "type O = { desdeElLibro: boolean }; f({ desdeElLibro: false }); o.desdeElLibro;",
      ),
    ).toBe(0);
  });
});
