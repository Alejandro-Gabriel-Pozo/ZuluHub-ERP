/** Lectura de `ci.yml` como texto. Parte de la vigilancia de la versión anterior (ver `../no-debilitar.cjs`). */

const sinComentario = (valor) => valor.replace(/\s#.*/, "").trim();

const sinComillas = (valor) => (/^(["'])[^"']*\1$/.test(valor) ? valor.slice(1, -1) : valor);

const escalar = (valor) => sinComillas(sinComentario(valor));

const COMANDO_DEL_GUARDIAN = ["node", "arquitectura/contratos/guardian.cjs"];

const COMANDO_DE_LA_DEUDA = ["node", "arquitectura/deuda/deuda.cjs"];

const COMANDO_DE_LOS_CAMPOS = ["node", "arquitectura/deuda/campos-sin-dato.cjs"];

/** La opción con que el paso de CI compara con la rama base extraída en `base/`. */
const OPCION_DE_LA_BASE = "--base=base";

/** Una opción suelta (`--base`, `-v`, `--base=x`): un solo cuantificador y sin repetición externa. */
const OPCION_DEL_GUARDIAN = /^--?[\w=./-]+$/;

/**
 * ¿Estos tokens son `node arquitectura/contratos/guardian.cjs` seguido solo de opciones? Análisis LINEAL:
 * compara el comando token por token y valida cada opción con una regex simple. No usa una regex con un
 * grupo repetido (`(?:\s+--?[\w=./-]+)*`) porque `-` está en la clase y el grupo queda ambiguo: con el texto
 * de `ci.yml` que escribe quien abre el PR, eso podía hacer backtracking exponencial (CodeQL js/redos).
 */
function esComandoDe(comando, tokens) {
  for (let i = 0; i < comando.length; i += 1) {
    if (tokens[i] !== comando[i]) return false;
  }
  for (let i = comando.length; i < tokens.length; i += 1) {
    if (!OPCION_DEL_GUARDIAN.test(tokens[i])) return false;
  }
  return true;
}

const esComandoDelGuardian = (tokens) => esComandoDe(COMANDO_DEL_GUARDIAN, tokens);

/** Los tokens del comando que escribe una línea de un paso (sin el guion de la lista ni el `run:`). */
function tokensDeLaLinea(linea) {
  let resto = linea.trim();
  if (/^-\s/.test(resto)) resto = resto.slice(1).trimStart();
  if (resto.startsWith("run:")) resto = resto.slice("run:".length).trimStart();
  return resto.split(/\s+/);
}

/** La línea de un paso que corre el guardián tal cual: sin `|| true` ni otro operador (opciones sí). */
function ejecutaElGuardian(linea) {
  return esComandoDelGuardian(tokensDeLaLinea(linea));
}

/** La línea corre ese comando tal cual: `"sola"`, o `"con-base"` si lleva exactamente `--base=base`; si no, `null`. */
function formaDelComando(comandoBuscado, linea) {
  const comando = tokensDeLaLinea(linea).join(" ");
  const sola = comandoBuscado.join(" ");
  if (comando === sola) return "sola";
  return comando === `${sola} ${OPCION_DE_LA_BASE}` ? "con-base" : null;
}

const formaDeLaDeuda = (linea) => formaDelComando(COMANDO_DE_LA_DEUDA, linea);

const formaDeLosCampos = (linea) => formaDelComando(COMANDO_DE_LOS_CAMPOS, linea);

/**
 * Lee los jobs de un `ci.yml` con la línea de cada cosa que interesa. Es un análisis de TEXTO que entiende
 * el estilo que Prettier impone (jobs a 2 espacios, propiedades de job a 4, `needs` en lista de flujo o de
 * bloque); lo que no entiende lo rechaza con `{ error }`, no lo ignora.
 *
 * @returns {{ valor: Map<string, object>, lineaDeJobs: number } | { error: string }}
 */
function leerCi(texto) {
  const lineas = texto.replaceAll("\r", "").split("\n");
  const inicio = lineas.findIndex((linea) => /^jobs:\s*$/.test(linea));
  if (inicio < 0) return { error: "no hay una sección `jobs:`" };
  const bloques = new Map();
  let actual = null;
  for (let i = inicio + 1; i < lineas.length; i += 1) {
    const linea = lineas[i];
    if (linea.trimStart().startsWith("#")) continue;
    const entrada = { n: i + 1, t: linea };
    if (linea.trim() === "") {
      actual?.cuerpo.push(entrada);
      continue;
    }
    if (/^\S/.test(linea)) break;
    const cabecera = /^ {2}([A-Za-z0-9_-]+):\s*$/.exec(linea);
    if (cabecera !== null) {
      if (bloques.has(cabecera[1])) return { error: `el job «${cabecera[1]}» está duplicado` };
      actual = { id: cabecera[1], linea: i + 1, cuerpo: [] };
      bloques.set(cabecera[1], actual);
    } else if (/^ {1,3}\S/.test(linea)) {
      return { error: `línea inesperada en el nivel de los jobs: «${linea.trim()}»` };
    } else if (actual === null) {
      return { error: `contenido antes del primer job: «${linea.trim()}»` };
    } else {
      actual.cuerpo.push(entrada);
    }
  }
  if (bloques.size === 0) return { error: "la sección `jobs:` no tiene ningún job" };
  const jobs = new Map();
  for (const bloque of bloques.values()) {
    const job = leerJob(bloque);
    if (job.error !== undefined) return { error: job.error };
    jobs.set(bloque.id, job);
  }
  return { valor: jobs, lineaDeJobs: inicio + 1 };
}

function leerJob({ id, linea, cuerpo }) {
  const propiedad = (nombre) => {
    for (const l of cuerpo) {
      const encontrada = new RegExp(`^ {4}${nombre}:[ \\t]*(.*)$`).exec(l.t);
      if (encontrada !== null) return { valor: escalar(encontrada[1]), linea: l.n };
    }
    return undefined;
  };
  const needs = leerNeeds(cuerpo);
  if (needs.error !== undefined) return { error: `job «${id}»: ${needs.error}` };
  const si = propiedad("if");
  return {
    id,
    linea,
    needs: needs.lista,
    lineaNeeds: needs.linea,
    si: si?.valor,
    lineaSi: si?.linea,
    // Cualquier mención, en el job, en un paso o en la estrategia: todas dejan pasar un fallo.
    continuaConError: cuerpo.filter((l) => l.t.includes("continue-on-error")).map((l) => l.n),
    pasos: leerPasos(cuerpo),
  };
}

/** Los pasos de `steps:` de un job: su rango de líneas, su `if` y si ejecutan el guardián o la deuda. */
function leerPasos(cuerpo) {
  const pasos = [];
  let enSteps = false;
  let paso = null;
  for (const l of cuerpo) {
    if (l.t.trim() === "") continue;
    if (/^ {4}\S/.test(l.t)) {
      enSteps = /^ {4}steps:\s*$/.test(l.t);
      paso = null;
      continue;
    }
    if (!enSteps) continue;
    if (/^ {6}-(?:\s|$)/.test(l.t)) {
      paso = {
        desde: l.n,
        hasta: l.n,
        ejecutaGuardian: false,
        deudaSola: false,
        deudaConBase: false,
        camposSola: false,
        camposConBase: false,
        si: undefined,
      };
      pasos.push(paso);
    }
    if (paso === null) continue;
    paso.hasta = l.n;
    if (ejecutaElGuardian(l.t)) paso.ejecutaGuardian = true;
    const deuda = formaDeLaDeuda(l.t);
    if (deuda === "sola") paso.deudaSola = true;
    if (deuda === "con-base") paso.deudaConBase = true;
    const campos = formaDeLosCampos(l.t);
    if (campos === "sola") paso.camposSola = true;
    if (campos === "con-base") paso.camposConBase = true;
    const si = /^ {6}-\s+if:\s*(.*)|^ {8}if:\s*(.*)/.exec(l.t);
    if (si !== null && paso.si === undefined) {
      paso.si = { valor: escalar(si[1] ?? si[2]), linea: l.n };
    }
  }
  return pasos;
}

const PROPIEDAD_NEEDS = /^ {4}needs:(.*)/;

function leerNeeds(cuerpo) {
  const donde = cuerpo.findIndex((l) => PROPIEDAD_NEEDS.test(l.t));
  if (donde < 0) return { lista: [], linea: undefined };
  const linea = cuerpo[donde].n;
  let desde = donde;
  let valor = sinComentario(PROPIEDAD_NEEDS.exec(cuerpo[donde].t)[1]);
  const siguiente = cuerpo[donde + 1];
  if (valor === "" && siguiente !== undefined && sinComentario(siguiente.t).startsWith("[")) {
    desde = donde + 1;
    valor = sinComentario(cuerpo[desde].t);
  }
  if (valor.startsWith("[")) {
    let texto = valor;
    for (let i = desde + 1; !texto.includes("]") && i < cuerpo.length; i += 1) {
      texto += ` ${sinComentario(cuerpo[i].t)}`;
    }
    if (!texto.includes("]")) return { error: "la lista `needs` no cierra" };
    return {
      linea,
      lista: texto
        .slice(1, texto.indexOf("]"))
        .split(",")
        .map((n) => sinComillas(n.trim()))
        .filter((n) => n !== ""),
    };
  }
  if (valor !== "") return { lista: [sinComillas(valor)], linea };
  const lista = [];
  for (const l of cuerpo.slice(donde + 1)) {
    const item = /^ {5,}-\s(.+)/.exec(l.t)?.[1];
    if (item === undefined) break;
    lista.push(escalar(item));
  }
  return { lista, linea };
}

module.exports = {
  COMANDO_DE_LA_DEUDA,
  esComandoDe,
  esComandoDelGuardian,
  ejecutaElGuardian,
  formaDeLaDeuda,
  formaDeLosCampos,
  leerCi,
};
