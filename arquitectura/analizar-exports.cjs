/**
 * El análisis de los EXPORTS de un archivo `.ts` para la selección por símbolo (`seleccion-por-simbolo.cjs`, modo observación, PR2 del arnés de selección, dueño, 15/12/2026): la huella de cada export (firma y cuerpo por
 * separado), si se puede acotar a quienes lo importan, y qué cambió entre dos versiones. Todo lo que no se puede asegurar cuenta el archivo ENTERO (el mismo resultado que el plan de hoy). Un export que usa a otro que
 * cambió cambió también (su texto es el mismo, su resultado no), y un valor que se calcula al importar (clase, enum, expresión con llamadas) afecta a todo el que importe el archivo, no solo a quien lo nombra.
 * Chequeo: `test/arquitectura/seleccion-por-simbolo.test.ts`.
 */
const ts = require("typescript");

const imprimidor = ts.createPrinter({ removeComments: true });
const tieneModificador = (nodo, bandera) => (ts.getSyntacticModifierFlags(nodo) & bandera) !== 0;
const tieneExport = (nodo) => tieneModificador(nodo, ts.ModifierFlags.Export);
const tieneDefault = (nodo) => tieneModificador(nodo, ts.ModifierFlags.Default);

/** El archivo parseado, o `null` si no se puede asegurar que sea código válido (ante la duda, entero). */
function parsear(texto, archivo) {
  const tipo = archivo.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const fuente = ts.createSourceFile(archivo, texto, ts.ScriptTarget.Latest, true, tipo);
  // `parseDiagnostics` no es API pública: si no es una lista, el archivo no se puede dar por bien parseado.
  if (!Array.isArray(fuente.parseDiagnostics) || fuente.parseDiagnostics.length > 0) return null;
  return fuente;
}

/**
 * La firma (lo que ven quienes lo usan: el texto desde `desde` hasta el cuerpo) y el cuerpo de una función; sin cuerpo (una sobrecarga) todo es firma. La firma va en texto crudo: un cambio de formato en ella cuenta como
 * cambio de firma (de más, nunca de menos).
 */
function partesDeUnaFuncion(desde, funcion, fuente, imprimir) {
  if (funcion.body === undefined) return { firma: imprimir(funcion), cuerpo: "" };
  return {
    firma: fuente.text.slice(desde.getStart(fuente), funcion.body.getStart(fuente)),
    cuerpo: imprimir(funcion.body),
  };
}

/** Todos los nombres (identificadores) que aparecen dentro de un nodo: cuenta de más (propiedades, variables locales), nunca de menos. */
function identificadores(nodo, salida = new Set()) {
  if (ts.isIdentifier(nodo)) salida.add(nodo.text);
  // La función no devuelve nada a propósito: `forEachChild` corta en el primer valor que no sea `undefined`.
  ts.forEachChild(nodo, (hijo) => {
    identificadores(hijo, salida);
  });
  return salida;
}

/** ¿Una expresión es un valor sin efectos al ejecutarse (literales y estructuras de literales)? Solo así un valor exportado puede cambiar sin afectar a quien no lo importa. */
function esPuro(nodo) {
  if (
    ts.isNumericLiteral(nodo) ||
    ts.isStringLiteralLike(nodo) ||
    nodo.kind === ts.SyntaxKind.TrueKeyword ||
    nodo.kind === ts.SyntaxKind.FalseKeyword ||
    nodo.kind === ts.SyntaxKind.NullKeyword
  )
    return true;
  if (ts.isPrefixUnaryExpression(nodo)) return esPuro(nodo.operand);
  if (
    ts.isParenthesizedExpression(nodo) ||
    ts.isAsExpression(nodo) ||
    ts.isSatisfiesExpression(nodo)
  )
    return esPuro(nodo.expression);
  if (ts.isArrayLiteralExpression(nodo)) return nodo.elements.every(esPuro);
  if (ts.isObjectLiteralExpression(nodo)) {
    return nodo.properties.every(
      (propiedad) => ts.isPropertyAssignment(propiedad) && esPuro(propiedad.initializer),
    );
  }
  return false;
}

/**
 * Los exports de un archivo con su huella, y el resto del código (todo lo que no es un export con nombre). `null` si no se puede analizar.
 *
 * @returns {{ simbolos: Map<string, { firma: string, cuerpo: string, tipo: boolean }>, resto: string } | null}
 */
function analizar(texto, archivo) {
  const fuente = parsear(texto, archivo);
  if (fuente === null) return null;
  const imprimir = (nodo) => imprimidor.printNode(ts.EmitHint.Unspecified, nodo, fuente);
  const simbolos = new Map();
  const resto = [];
  const restoRefs = new Set();
  const anotar = (nombre, firma, cuerpo, tipo, acotable, nodo) => {
    const previo = simbolos.get(nombre);
    simbolos.set(nombre, {
      firma: previo === undefined ? firma : `${previo.firma}\n${firma}`,
      cuerpo: previo === undefined ? cuerpo : `${previo.cuerpo}\n${cuerpo}`,
      tipo: previo === undefined ? tipo : previo.tipo && tipo,
      acotable: (previo?.acotable ?? true) && acotable,
      refs: new Set([
        ...(previo?.refs ?? []),
        ...(nodo === undefined ? [] : identificadores(nodo)),
      ]),
    });
  };
  for (const sentencia of fuente.statements) {
    if (ts.isExportAssignment(sentencia)) {
      if (sentencia.isExportEquals === true) return null;
      anotar("default", imprimir(sentencia), "", false, esPuro(sentencia.expression), sentencia);
    } else if (ts.isExportDeclaration(sentencia)) {
      const clausula = sentencia.exportClause;
      if (clausula === undefined || ts.isNamespaceExport(clausula)) {
        resto.push(imprimir(sentencia));
      } else {
        const modulo =
          sentencia.moduleSpecifier === undefined ? "" : imprimir(sentencia.moduleSpecifier);
        for (const elemento of clausula.elements) {
          const origen = (elemento.propertyName ?? elemento.name).text;
          const soloTipo = sentencia.isTypeOnly || elemento.isTypeOnly;
          anotar(
            elemento.name.text,
            `reexport ${modulo} ${origen} ${soloTipo}`,
            "",
            soloTipo,
            soloTipo,
            sentencia.moduleSpecifier === undefined ? elemento : undefined,
          );
        }
      }
    } else if (!tieneExport(sentencia)) {
      resto.push(imprimir(sentencia));
      identificadores(sentencia, restoRefs);
    } else if (ts.isVariableStatement(sentencia)) {
      for (const declaracion of sentencia.declarationList.declarations) {
        if (!ts.isIdentifier(declaracion.name)) return null;
        const valor = declaracion.initializer;
        const esFuncion =
          valor !== undefined && (ts.isArrowFunction(valor) || ts.isFunctionExpression(valor));
        const partes = esFuncion
          ? partesDeUnaFuncion(declaracion, valor, fuente, imprimir)
          : { firma: imprimir(declaracion), cuerpo: "" };
        anotar(
          declaracion.name.text,
          partes.firma,
          partes.cuerpo,
          false,
          esFuncion || valor === undefined || esPuro(valor),
          declaracion,
        );
      }
    } else if (ts.isFunctionDeclaration(sentencia)) {
      const partes = partesDeUnaFuncion(sentencia, sentencia, fuente, imprimir);
      anotar(
        tieneDefault(sentencia) ? "default" : sentencia.name.text,
        partes.firma,
        partes.cuerpo,
        false,
        true,
        sentencia,
      );
    } else if (
      ts.isClassDeclaration(sentencia) ||
      ts.isInterfaceDeclaration(sentencia) ||
      ts.isTypeAliasDeclaration(sentencia) ||
      ts.isEnumDeclaration(sentencia)
    ) {
      const nombre = tieneDefault(sentencia) ? "default" : sentencia.name.text;
      const esTipo = ts.isInterfaceDeclaration(sentencia) || ts.isTypeAliasDeclaration(sentencia);
      anotar(nombre, imprimir(sentencia), "", esTipo, esTipo, sentencia);
    } else return null;
  }
  return { simbolos, resto: resto.join("\n"), restoRefs };
}

/**
 * Qué cambió entre dos versiones de un archivo: `entero` (no se puede acotar) o los símbolos que cambiaron, cada uno con su clase.
 *
 * @returns {{ tipo: "entero", razon: string } | { tipo: "simbolos", cambios: { nombre: string, clase: "cuerpo" | "firma" | "agregado" | "quitado" }[] }}
 */
function compararVersiones(base, cabeza) {
  if (base === null || cabeza === null) return { tipo: "entero", razon: "no se puede analizar" };
  if (base.resto !== cabeza.resto) {
    return {
      tipo: "entero",
      razon: "cambió código que no es un export, un import o un `export *`",
    };
  }
  const cambios = [];
  for (const nombre of new Set([...base.simbolos.keys(), ...cabeza.simbolos.keys()])) {
    const antes = base.simbolos.get(nombre);
    const despues = cabeza.simbolos.get(nombre);
    if (antes === undefined) cambios.push({ nombre, clase: "agregado" });
    else if (despues === undefined) cambios.push({ nombre, clase: "quitado" });
    else if (antes.firma !== despues.firma) cambios.push({ nombre, clase: "firma" });
    else if (antes.cuerpo !== despues.cuerpo) cambios.push({ nombre, clase: "cuerpo" });
  }
  const versiones = [base, cabeza];
  const cambiados = new Set(cambios.map((c) => c.nombre));
  const usaCambiados = (refs) => [...refs].some((nombre) => cambiados.has(nombre));
  // Un export que usa a otro que cambió cambió también: su texto es el mismo pero su resultado no.
  for (let crecio = true; crecio;) {
    crecio = false;
    for (const nombre of new Set([...base.simbolos.keys(), ...cabeza.simbolos.keys()])) {
      if (
        cambiados.has(nombre) ||
        !versiones.some((v) => usaCambiados(v.simbolos.get(nombre)?.refs ?? []))
      )
        continue;
      cambios.push({ nombre, clase: "dependiente" });
      cambiados.add(nombre);
      crecio = true;
    }
  }
  if (versiones.some((v) => usaCambiados(v.restoRefs))) {
    return { tipo: "entero", razon: "el código interno usa un export que cambió" };
  }
  if (
    cambios.some(({ nombre }) => versiones.some((v) => v.simbolos.get(nombre)?.acotable === false))
  ) {
    return {
      tipo: "entero",
      razon:
        "cambió un export que se ejecuta al importarlo (clase, enum, valor calculado o re-export de valor)",
    };
  }
  return { tipo: "simbolos", cambios };
}

module.exports = { parsear, analizar, compararVersiones };
