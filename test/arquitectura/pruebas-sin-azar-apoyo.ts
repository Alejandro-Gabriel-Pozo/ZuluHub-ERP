import ts from "typescript";

/**
 * Analizador de `pruebas-sin-azar.test.ts`. Encuentra, en el código de una prueba, las aserciones NEGATIVAS que buscan dígitos en el texto de un `JSON.stringify(...)`:
 *   expect(JSON.stringify(x)).not.toMatch(/1000|monto/)      ← una rama de solo dígitos
 *   expect(texto).not.toMatch(/\d{11}/)                      ← con `const texto = JSON.stringify(...)` en el mismo archivo
 *   expect(JSON.stringify(x)).not.toContain("77")            ← un texto de solo dígitos
 * Previene: una prueba que falla UNA de cada tantas corridas porque un UUID al azar del mismo JSON contiene esos dígitos («…500094cc…» contiene «5000»; falló #681, 30/11/2026). Un UUID de 32
 * caracteres hexadecimales contiene «1000» con probabilidad ~0,05 % y «77» con ~13 %: el JSON trae varios, así que el fallo es real, intermitente y sin relación con el cambio. La forma correcta es mirar las CLAVES
 * del objeto (`Object.keys(...)`) o un valor exacto, no dígitos sueltos en un texto.
 * Solo las aserciones NEGATIVAS (`.not.`): una afirmación positiva con dígitos fijos no puede fallar por coincidencia del azar.
 * LÍMITES (no ve): un texto armado sin `JSON.stringify` (una plantilla, `String(x)`, `.join`), un id al azar en un texto que no viene de `JSON.stringify`, una regex guardada en una constante o armada con
 * `new RegExp`, un `JSON.stringify` guardado en una variable de OTRO archivo o reasignada, una rama con dígitos mezclados con otros caracteres (`#aa000`: el prefijo hace imposible que un UUID la contenga).
 * Lo que no puede analizar (un archivo que no compila) cuenta como `noAnalizable` (fail-closed).
 */

export type AsercionConAzar = Readonly<{ linea: number; texto: string }>;

/** Las ramas de una regex (`a|b|c` al nivel de arriba, sin entrar en grupos ni en clases). */
export function ramasDe(patron: string): string[] {
  const ramas: string[] = [];
  let actual = "";
  let profundidad = 0;
  let enClase = false;
  for (let i = 0; i < patron.length; i++) {
    const c = patron.charAt(i);
    if (c === "\\") {
      actual += c + patron.charAt(i + 1);
      i++;
      continue;
    }
    if (enClase) {
      if (c === "]") enClase = false;
      actual += c;
      continue;
    }
    if (c === "[") enClase = true;
    else if (c === "(") profundidad++;
    else if (c === ")") profundidad--;
    if (c === "|" && profundidad === 0 && !enClase) {
      ramas.push(actual);
      actual = "";
      continue;
    }
    actual += c;
  }
  ramas.push(actual);
  return ramas;
}

/** Una pieza de una rama de solo dígitos: un dígito literal o `\d` con su cuantificador. */
const PIEZA = /(\d)|\\d(\{(\d+)(?:,\d*)?\}|[+*?])?/y;

/** ¿La rama busca SOLO dígitos y pide al menos 3 seguidos (literales o `\d{n}` con n ≥ 3)? `\d+` y `\d` sueltos no (siempre calzan o dependen del contenido, no del azar). */
export function esRamaDeDigitos(rama: string): boolean {
  if (rama === "") return false;
  let posicion = 0;
  let minimos = 0;
  PIEZA.lastIndex = 0;
  while (posicion < rama.length) {
    PIEZA.lastIndex = posicion;
    const pieza = PIEZA.exec(rama);
    if (pieza === null) return false;
    minimos += pieza[1] !== undefined ? 1 : pieza[3] !== undefined ? Number(pieza[3]) : 1;
    posicion = PIEZA.lastIndex;
  }
  return minimos >= 3;
}

/** ¿Este texto pide solo dígitos y se puede encontrar por azar en un UUID (2 o más)? */
export const esTextoDeDigitos = (texto: string): boolean => /^\d{2,}$/.test(texto);

const sinParentesis = (nodo: ts.Expression): ts.Expression =>
  ts.isParenthesizedExpression(nodo) || ts.isAwaitExpression(nodo)
    ? sinParentesis(nodo.expression)
    : nodo;

const esJsonStringify = (nodo: ts.Expression): boolean => {
  const n = sinParentesis(nodo);
  return (
    ts.isCallExpression(n) &&
    ts.isPropertyAccessExpression(n.expression) &&
    n.expression.expression.getText() === "JSON" &&
    n.expression.name.text === "stringify"
  );
};

/** Aserciones con azar en el código de un archivo. Lanza si el archivo no se puede leer como TypeScript. */
export function aserciones(archivo: string, codigo: string): AsercionConAzar[] {
  const fuente = ts.createSourceFile(
    archivo,
    codigo,
    ts.ScriptTarget.Latest,
    true,
    archivo.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const deJson = new Set<string>();
  const visitarDeclaraciones = (nodo: ts.Node): void => {
    if (
      ts.isVariableDeclaration(nodo) &&
      ts.isIdentifier(nodo.name) &&
      nodo.initializer !== undefined &&
      esJsonStringify(nodo.initializer)
    ) {
      deJson.add(nodo.name.text);
    }
    ts.forEachChild(nodo, visitarDeclaraciones);
  };
  visitarDeclaraciones(fuente);

  const encontradas: AsercionConAzar[] = [];
  const visitar = (nodo: ts.Node): void => {
    if (
      ts.isCallExpression(nodo) &&
      ts.isPropertyAccessExpression(nodo.expression) &&
      (nodo.expression.name.text === "toMatch" || nodo.expression.name.text === "toContain")
    ) {
      const matcher = nodo.expression.name.text;
      const objeto = nodo.expression.expression;
      // Solo `expect(...).not.<matcher>(...)`.
      if (
        ts.isPropertyAccessExpression(objeto) &&
        objeto.name.text === "not" &&
        ts.isCallExpression(objeto.expression) &&
        objeto.expression.expression.getText() === "expect"
      ) {
        const sujeto = objeto.expression.arguments[0];
        const argumento = nodo.arguments[0];
        const sujetoEsJson =
          sujeto !== undefined &&
          (esJsonStringify(sujeto) ||
            (ts.isIdentifier(sinParentesis(sujeto)) &&
              deJson.has(sinParentesis(sujeto).getText())));
        if (sujetoEsJson && argumento !== undefined) {
          let malo = false;
          if (matcher === "toMatch" && ts.isRegularExpressionLiteral(argumento)) {
            const patron = argumento.text.slice(1, argumento.text.lastIndexOf("/"));
            malo = ramasDe(patron).some(esRamaDeDigitos);
          } else if (matcher === "toContain" && ts.isStringLiteralLike(argumento)) {
            malo = esTextoDeDigitos(argumento.text);
          }
          if (malo) {
            encontradas.push({
              linea: fuente.getLineAndCharacterOfPosition(nodo.getStart()).line + 1,
              texto: nodo.getText().replace(/\s+/g, " ").slice(0, 120),
            });
          }
        }
      }
    }
    ts.forEachChild(nodo, visitar);
  };
  visitar(fuente);
  return encontradas;
}
