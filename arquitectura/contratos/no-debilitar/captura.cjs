/** La instantánea de un árbol; el código del árbol se carga en un proceso hijo. Parte de la vigilancia de la versión anterior (ver `../no-debilitar.cjs`). */
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const {
  ARCHIVOS,
  RESULTADOS_QUE_NO_SON_VERDE,
  JOB_DEL_GUARDIAN,
  JOB_DEL_GATE,
  esObjeto,
  esTexto,
  listaOVacia,
} = require("./comun.cjs");
const { leerCi } = require("./leer-ci.cjs");
const {
  leerRetiros,
  leerEvasiones,
  leerConstante,
  leerPaquete,
  leerDeuda,
} = require("./leer-datos.cjs");

/**
 * La lista de invariantes y mutaciones de la matriz (`invariantes.cjs`), tolerante a la forma de la
 * exportación: una lista, o un objeto con `INVARIANTES`/`invariantes`, o su primera propiedad que sea lista.
 * Una mutación se identifica por su `id`; si no lo trae, por `tipo` y su orden dentro del invariante.
 */
function extraerInvariantes(modulo) {
  const lista = Array.isArray(modulo)
    ? modulo
    : [modulo?.INVARIANTES, modulo?.invariantes, ...Object.values(modulo ?? {})].find(
        Array.isArray,
      );
  if (lista === undefined)
    throw new Error("no encuentro la lista de invariantes en la exportación");
  const ids = [];
  const mutaciones = [];
  for (const invariante of lista) {
    if (!esTexto(invariante?.id)) continue;
    ids.push(invariante.id);
    const vistos = new Map();
    for (const mutacion of listaOVacia(invariante.mutaciones)) {
      const tipo = String(mutacion?.tipo ?? "?");
      const orden = vistos.get(tipo) ?? 0;
      vistos.set(tipo, orden + 1);
      const id = esTexto(mutacion?.id) ? mutacion.id : `${tipo}#${orden + 1}`;
      mutaciones.push({ invariante: invariante.id, id });
    }
  }
  return { ids, mutaciones };
}

/**
 * Lo permitido en cada clase excluida como una lista plana de textos por clase (`extension:.md`,
 * `ruta:package-lock.json`). `null` si el módulo no define la constante (una base anterior a este
 * chequeo); una constante mal formada lanza, y la sección queda ilegible.
 */
function permitidasEnClasesExcluidas(valor) {
  if (valor === undefined) return null;
  if (!esObjeto(valor)) throw new Error("«PERMITIDO_EN_CLASE_EXCLUIDA» no es un objeto");
  return Object.fromEntries(
    Object.entries(valor).map(([clase, permitido]) => {
      if (!esObjeto(permitido)) throw new Error(`lo permitido en «${clase}» no es un objeto`);
      return [
        clase,
        [
          ...listaOVacia(permitido.extensiones).map((e) => `extension:${String(e)}`),
          ...listaOVacia(permitido.rutas).map((r) => `ruta:${String(r)}`),
        ],
      ];
    }),
  );
}

const resumirDetector = (detector) => ({
  tipo: esObjeto(detector) ? detector.tipo : undefined,
  clases: esObjeto(detector) ? listaOVacia(detector.clases).map(String) : [],
});

const resumirContrato = (contrato) => {
  const c = esObjeto(contrato) ? contrato : {};
  const fuente = esObjeto(c.fuenteDeVerdad) ? c.fuenteDeVerdad : {};
  return {
    id: esTexto(c.id) ? c.id : null,
    version: typeof c.version === "string" ? c.version : null,
    fuente: { archivo: fuente.archivo, exportacion: fuente.exportacion, variable: fuente.variable },
    detectores: listaOVacia(c.deteccion).map(resumirDetector),
    // El motivo de «no puede haber un detector de definición» (texto) o `null` si no lo declara.
    sinDefinicion:
      c.sinDetectorDeDefinicion === undefined ? null : String(c.sinDetectorDeDefinicion),
  };
};

/**
 * Se ejecuta en el proceso hijo: carga el código de `raiz` y devuelve, por sección, `{ valor }`,
 * `{ ausente: true }` o `{ error }`. `idsDeJobs` son los jobs de su `ci.yml`: sirven para armar el `needs`
 * con que se prueba `evaluarGate` (todo en verde salvo el guardián caído).
 */
function extraer(raiz, idsDeJobs) {
  const cargar = (archivo, leer) => {
    const ruta = path.join(raiz, archivo);
    if (!fs.existsSync(ruta)) return { ausente: true };
    try {
      return { valor: leer(require(ruta)) };
    } catch (error) {
      return { error: String(error?.message ?? error) };
    }
  };
  const lista = (valor, nombre) => {
    if (!Array.isArray(valor)) throw new Error(`«${nombre}» no es una lista`);
    return valor.map(String);
  };
  return {
    registro: cargar(ARCHIVOS.registro, (modulo) => {
      if (!Array.isArray(modulo)) throw new Error("el registro no es una lista de contratos");
      return modulo.map(resumirContrato);
    }),
    codigos: cargar(ARCHIVOS.codigos, (m) => lista(m.CODIGOS_DE_FALLA, "CODIGOS_DE_FALLA")),
    clases: cargar(ARCHIVOS.clasificacion, (m) => ({
      esperadas: lista(m.CLASES_ESPERADAS, "CLASES_ESPERADAS"),
      excluibles: lista(m.CLASES_EXCLUIBLES, "CLASES_EXCLUIBLES"),
      permitidas: permitidasEnClasesExcluidas(m.PERMITIDO_EN_CLASE_EXCLUIDA),
    })),
    invariantes: cargar(ARCHIVOS.invariantes, extraerInvariantes),
    gate: cargar(ARCHIVOS.evaluarGate, (m) => {
      if (typeof m.evaluarGate !== "function") throw new Error("no exporta «evaluarGate»");
      const verde = Object.fromEntries(
        idsDeJobs
          .filter((id) => id !== JOB_DEL_GATE)
          .map((id) => [
            id,
            { result: "success", outputs: id === "mutacion-plan" ? { hay: "true" } : {} },
          ]),
      );
      const llamar = (needs) => lista(m.evaluarGate(needs), "el resultado de evaluarGate");
      return {
        conGuardianCaido: Object.fromEntries(
          RESULTADOS_QUE_NO_SON_VERDE.map((resultado) => [
            resultado,
            llamar({ ...verde, [JOB_DEL_GUARDIAN]: { result: resultado } }),
          ]),
        ),
      };
    }),
  };
}

const MARCA_DEL_RESULTADO = "@@NO-DEBILITAR@@";

const SECCIONES_DEL_HIJO = Object.freeze(["registro", "codigos", "clases", "invariantes", "gate"]);

/** Lanza `--extraer` (este mismo script) como proceso hijo sobre `raiz` y devuelve sus secciones. */
function extraerEnProceso(raiz, idsDeJobs) {
  try {
    const salida = execFileSync(
      process.execPath,
      [path.join(__dirname, "../no-debilitar.cjs"), "--extraer", raiz, JSON.stringify(idsDeJobs)],
      {
        cwd: raiz,
        encoding: "utf8",
        timeout: 60_000,
        maxBuffer: 16 * 1024 * 1024,
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    // El código del PR puede imprimir lo que quiera al cargarse: solo vale la línea marcada.
    const linea = salida.split("\n").findLast((l) => l.startsWith(MARCA_DEL_RESULTADO));
    if (linea === undefined) throw new Error("el proceso no devolvió resultado");
    const datos = JSON.parse(linea.slice(MARCA_DEL_RESULTADO.length));
    return Object.fromEntries(SECCIONES_DEL_HIJO.map((nombre) => [nombre, datos[nombre]]));
  } catch (error) {
    const detalle = String(error.stderr || error.message)
      .trim()
      .split("\n")[0];
    return Object.fromEntries(
      SECCIONES_DEL_HIJO.map((nombre) => [
        nombre,
        { error: `no se pudo cargar el código: ${detalle}` },
      ]),
    );
  }
}

/**
 * Lee un árbol (la base o el PR) y arma su instantánea. Es lo único que toca el disco.
 * @param {string} raiz
 */
function capturar(raiz) {
  const leerTexto = (relativa) => {
    try {
      return fs.readFileSync(path.join(raiz, relativa), "utf8");
    } catch {
      return null;
    }
  };
  const textoDeCi = leerTexto(ARCHIVOS.ci);
  const ci = textoDeCi === null ? { ausente: true } : leerCi(textoDeCi);
  const textoDeExcepciones = leerTexto(ARCHIVOS.excepciones);
  return {
    ...extraerEnProceso(raiz, ci.valor === undefined ? [] : [...ci.valor.keys()]),
    retiros: leerRetiros(leerTexto(ARCHIVOS.retiros)),
    evasiones: leerEvasiones(leerTexto(ARCHIVOS.evasiones), leerTexto(ARCHIVOS.evasionesExternas)),
    plazo: leerConstante(textoDeExcepciones, "PLAZO_MAXIMO_DIAS"),
    aviso: leerConstante(textoDeExcepciones, "DIAS_DE_AVISO"),
    ci,
    paquete: leerPaquete(leerTexto(ARCHIVOS.paquete)),
    deuda: leerDeuda(leerTexto(ARCHIVOS.deudaRegistro), leerTexto(ARCHIVOS.deudaConfiguracion)),
  };
}

// ---------------------------------------------------------------------------------------------
// Chequeos: funciones puras (base, pr, contexto) → hallazgos. `donde` lo resuelve el ubicador sobre el PR.
// ---------------------------------------------------------------------------------------------

module.exports = {
  extraerInvariantes,
  extraer,
  MARCA_DEL_RESULTADO,
  capturar,
};
