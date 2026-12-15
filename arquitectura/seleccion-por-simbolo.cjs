/**
 * SELECCIÓN POR SÍMBOLO, en MODO OBSERVACIÓN (PR2 del arnés de selección, dueño, 15/12/2026): calcula qué grupos de mutación correrían si el plan mirara QUÉ exports cambiaron y quién los usa, y lo compara con el plan
 * actual. NO cambia qué corre: solo informa (log y resumen del paso). Hoy el plan sigue la regla ancha «el archivo cambió → todo el que lo importa, directa o indirectamente».
 *
 * Previene: no poder decidir con datos si recortar por símbolo vale la pena y es seguro (medido el 15/12/2026: una línea en `fiscal/superficie/facturacion.ts` arrastraba 53 grupos, ~301 min). Cada decisión nace cerrada:
 * ante cualquier cosa que no se pueda resolver el archivo cuenta ENTERO (el mismo resultado que el plan de hoy), así que el cálculo solo puede descartar aristas, nunca sumar grupos: el plan por símbolo es un SUBCONJUNTO del actual
 * (`test/arquitectura/seleccion-por-simbolo.test.ts` lo exige sobre grafos de juguete y sobre el real).
 *
 * Cómo: (1) de cada archivo `.ts` cambiado se saca, con la API de TypeScript, la huella de cada export (su firma y su cuerpo por separado); si cambió algo que no es un export (código interno, imports, `export *`) el archivo
 * cuenta entero; si no, cambiaron solo los exports cuya huella difiere (cuerpo, firma, agregado o quitado). (2) Se propaga hacia los que lo importan: un importador solo queda afectado si importa un símbolo cambiado; en ese caso
 * queda afectado ENTERO (no se mira adentro de él). Una arista que no usa ningún símbolo cambiado se poda. (3) El plan se calcula con el grafo podado, con el mismo planificador.
 * Dos modos: `estricto` (la regla del dueño: `export *`, re-exports, tipos de solo tipo, imports dinámicos, con efecto o de espacio de nombres = archivo entero) y `fino` (resuelve por nombre los re-exports, `export *` y los
 * imports de solo tipo; lo demás sigue siendo archivo entero). Chequeo: `test/arquitectura/seleccion-por-simbolo.test.ts` (una violación inyectada por caso).
 */
const ts = require("typescript");

const TODO = Symbol("archivo entero");
const MODOS = Object.freeze(["estricto", "fino"]);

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
  const anotar = (nombre, firma, cuerpo, tipo) => {
    const previo = simbolos.get(nombre);
    simbolos.set(nombre, {
      firma: previo === undefined ? firma : `${previo.firma}\n${firma}`,
      cuerpo: previo === undefined ? cuerpo : `${previo.cuerpo}\n${cuerpo}`,
      tipo: previo === undefined ? tipo : previo.tipo && tipo,
    });
  };
  for (const sentencia of fuente.statements) {
    if (ts.isExportAssignment(sentencia)) {
      if (sentencia.isExportEquals === true) return null;
      anotar("default", imprimir(sentencia), "", false);
    } else if (ts.isExportDeclaration(sentencia)) {
      const clausula = sentencia.exportClause;
      if (clausula === undefined || ts.isNamespaceExport(clausula)) resto.push(imprimir(sentencia));
      else {
        const modulo =
          sentencia.moduleSpecifier === undefined ? "" : imprimir(sentencia.moduleSpecifier);
        for (const elemento of clausula.elements) {
          const origen = (elemento.propertyName ?? elemento.name).text;
          const soloTipo = sentencia.isTypeOnly || elemento.isTypeOnly;
          anotar(elemento.name.text, `reexport ${modulo} ${origen} ${soloTipo}`, "", soloTipo);
        }
      }
    } else if (!tieneExport(sentencia)) resto.push(imprimir(sentencia));
    else if (ts.isVariableStatement(sentencia)) {
      for (const declaracion of sentencia.declarationList.declarations) {
        if (!ts.isIdentifier(declaracion.name)) return null;
        const valor = declaracion.initializer;
        const esFuncion =
          valor !== undefined && (ts.isArrowFunction(valor) || ts.isFunctionExpression(valor));
        const partes = esFuncion
          ? partesDeUnaFuncion(declaracion, valor, fuente, imprimir)
          : { firma: imprimir(declaracion), cuerpo: "" };
        anotar(declaracion.name.text, partes.firma, partes.cuerpo, false);
      }
    } else if (ts.isFunctionDeclaration(sentencia)) {
      const partes = partesDeUnaFuncion(sentencia, sentencia, fuente, imprimir);
      anotar(
        tieneDefault(sentencia) ? "default" : sentencia.name.text,
        partes.firma,
        partes.cuerpo,
        false,
      );
    } else if (
      ts.isClassDeclaration(sentencia) ||
      ts.isInterfaceDeclaration(sentencia) ||
      ts.isTypeAliasDeclaration(sentencia) ||
      ts.isEnumDeclaration(sentencia)
    ) {
      const nombre = tieneDefault(sentencia) ? "default" : sentencia.name.text;
      anotar(
        nombre,
        imprimir(sentencia),
        "",
        ts.isInterfaceDeclaration(sentencia) || ts.isTypeAliasDeclaration(sentencia),
      );
    } else return null;
  }
  return { simbolos, resto: resto.join("\n") };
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
  return { tipo: "simbolos", cambios };
}

/**
 * Cómo usa `modulo` (un módulo de la salida de la herramienta de importaciones) cada archivo que importa: `TODO`, o `{ nombres, reexports, estrella }`.
 *
 * @returns {Map<string, symbol | { nombres: Set<string>, reexports: { desde: string, hacia: string }[], estrella: boolean }>}
 */
function usosDe(modulo, texto, modo) {
  const usos = new Map();
  const fuente = texto === null ? null : parsear(texto, modulo.source);
  for (const dependencia of modulo.dependencies) {
    if (dependencia.couldNotResolve || dependencia.coreModule) continue;
    const destino = dependencia.resolved;
    if (usos.get(destino) === TODO) continue;
    const propias =
      fuente === null
        ? []
        : fuente.statements.filter(
            (s) =>
              (ts.isImportDeclaration(s) || ts.isExportDeclaration(s)) &&
              s.moduleSpecifier !== undefined &&
              s.moduleSpecifier.text === dependencia.module,
          );
    if (dependencia.dynamic === true || propias.length === 0) {
      usos.set(destino, TODO);
      continue;
    }
    const uso = usos.get(destino) ?? { nombres: new Set(), reexports: [], estrella: false };
    usos.set(
      destino,
      propias.every((sentencia) => aplicarSentencia(sentencia, uso, modo)) ? uso : TODO,
    );
  }
  return usos;
}

/** Suma lo que una sentencia usa de su origen a `uso`; `false` si no se puede acotar por nombre. */
function aplicarSentencia(sentencia, uso, modo) {
  const fino = modo === "fino";
  if (ts.isImportDeclaration(sentencia)) {
    const clausula = sentencia.importClause;
    if (clausula === undefined) return false;
    if (clausula.isTypeOnly && !fino) return false;
    if (clausula.name !== undefined) uso.nombres.add("default");
    const enlaces = clausula.namedBindings;
    if (enlaces === undefined) return true;
    if (ts.isNamespaceImport(enlaces)) return false;
    for (const elemento of enlaces.elements) {
      if (elemento.isTypeOnly && !fino) return false;
      uso.nombres.add((elemento.propertyName ?? elemento.name).text);
    }
    return true;
  }
  const clausula = sentencia.exportClause;
  if (!fino || (clausula !== undefined && ts.isNamespaceExport(clausula))) return false;
  if (clausula === undefined) uso.estrella = true;
  else {
    for (const elemento of clausula.elements) {
      uso.reexports.push({
        desde: (elemento.propertyName ?? elemento.name).text,
        hacia: elemento.name.text,
      });
    }
  }
  return true;
}

/**
 * Lo que una arista (importador → importado afectado en `afectado`) propaga: `TODO` (el importador queda afectado entero), el conjunto de nombres que re-exporta, o `null` si no usa nada de lo cambiado (arista muerta).
 */
function propagacion(uso, afectado) {
  if (uso === undefined || uso === TODO || afectado === TODO) return TODO;
  for (const nombre of uso.nombres) if (afectado.has(nombre)) return TODO;
  const pasan = new Set();
  for (const { desde, hacia } of uso.reexports) if (afectado.has(desde)) pasan.add(hacia);
  if (uso.estrella) for (const nombre of afectado) if (nombre !== "default") pasan.add(nombre);
  return pasan.size === 0 ? null : pasan;
}

/**
 * Propaga el cambio hacia los importadores y devuelve las aristas muertas (importador → importado) que no usan nada de lo cambiado.
 *
 * @param {{
 *   dependencias: Readonly<Record<string, readonly string[]>>,
 *   afectadosIniciales: ReadonlyMap<string, symbol | Set<string>>,
 *   usoDe: (importador: string, importado: string) => symbol | object | undefined,
 * }} entrada
 * @returns {{ muertas: Map<string, Set<string>>, afectados: Map<string, symbol | Set<string>> }}
 */
function propagar({ dependencias, afectadosIniciales, usoDe }) {
  const importadores = new Map();
  for (const importador of Object.keys(dependencias)) {
    for (const importado of dependencias[importador]) {
      if (!importadores.has(importado)) importadores.set(importado, []);
      importadores.get(importado).push(importador);
    }
  }
  const afectados = new Map(afectadosIniciales);
  const pendientes = [...afectados.keys()];
  while (pendientes.length > 0) {
    const importado = pendientes.pop();
    for (const importador of importadores.get(importado) ?? []) {
      const pasa = propagacion(usoDe(importador, importado), afectados.get(importado));
      if (pasa === null) continue;
      const actual = afectados.get(importador);
      if (actual === TODO) continue;
      let nuevo;
      if (pasa === TODO) nuevo = TODO;
      else {
        nuevo = new Set(actual ?? []);
        for (const nombre of pasa) nuevo.add(nombre);
        if (actual !== undefined && nuevo.size === actual.size) continue;
      }
      afectados.set(importador, nuevo);
      pendientes.push(importador);
    }
  }
  const muertas = new Map();
  for (const [importado, afectado] of afectados) {
    for (const importador of importadores.get(importado) ?? []) {
      if (propagacion(usoDe(importador, importado), afectado) !== null) continue;
      if (!muertas.has(importador)) muertas.set(importador, new Set());
      muertas.get(importador).add(importado);
    }
  }
  return { muertas, afectados };
}

/** El grafo sin las aristas muertas. */
function podar(dependencias, muertas) {
  return Object.fromEntries(
    Object.entries(dependencias).map(([archivo, importados]) => [
      archivo,
      importados.filter((importado) => !muertas.get(archivo)?.has(importado)),
    ]),
  );
}

/**
 * El análisis completo de un cambio: qué cambió en cada archivo `.ts`, y el grafo podado en cada modo.
 *
 * @param {{
 *   cambios: readonly string[],
 *   dependencias: Readonly<Record<string, readonly string[]>>,
 *   modulos: readonly { source: string, dependencies: readonly object[] }[],
 *   leerTexto: (archivo: string) => string | null,
 *   leerBase: (archivo: string) => string | null,
 * }} entrada
 */
function analizarElCambio({ cambios, dependencias, modulos, leerTexto, leerBase }) {
  const clasificacion = new Map();
  const iniciales = new Map();
  for (const archivo of cambios) {
    if (!/\.tsx?$/.test(archivo) || !(archivo in dependencias)) continue;
    const base = leerBase(archivo);
    const cabeza = leerTexto(archivo);
    const resultado =
      base === null || cabeza === null
        ? { tipo: "entero", razon: "archivo nuevo o borrado" }
        : compararVersiones(analizar(base, archivo), analizar(cabeza, archivo));
    clasificacion.set(archivo, resultado);
    if (resultado.tipo !== "entero")
      iniciales.set(archivo, new Set(resultado.cambios.map((c) => c.nombre)));
  }
  const porFuente = new Map(modulos.map((m) => [m.source, m]));
  const resultados = {};
  for (const modo of MODOS) {
    const usos = new Map();
    const usoDe = (importador, importado) => {
      const modulo = porFuente.get(importador);
      if (modulo === undefined) return TODO;
      if (!usos.has(importador)) usos.set(importador, usosDe(modulo, leerTexto(importador), modo));
      return usos.get(importador).get(importado) ?? TODO;
    };
    const { muertas } = propagar({ dependencias, afectadosIniciales: iniciales, usoDe });
    resultados[modo] = { muertas, dependencias: podar(dependencias, muertas) };
  }
  return { clasificacion, resultados };
}

/**
 * ¿Todo grupo de `seleccion` está en `actual`? (el plan por símbolo no puede sumar grupos).
 *
 * @returns {string[]} los grupos de más (vacío si cumple)
 */
function gruposDeMas(actual, seleccion) {
  const permitidos = new Set(actual.map((g) => g.grupo));
  return seleccion.filter((g) => !permitidos.has(g.grupo)).map((g) => g.grupo);
}

module.exports = {
  TODO,
  MODOS,
  analizar,
  compararVersiones,
  usosDe,
  propagacion,
  propagar,
  podar,
  analizarElCambio,
  gruposDeMas,
};
