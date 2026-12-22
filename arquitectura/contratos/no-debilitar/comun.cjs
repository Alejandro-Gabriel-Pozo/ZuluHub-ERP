/** Archivos vigilados, constantes y ayudas compartidas. Parte de la vigilancia de la versión anterior (ver `../no-debilitar.cjs`). */

const ARCHIVOS = Object.freeze({
  registro: "arquitectura/contratos/contratos.cjs",
  codigos: "arquitectura/contratos/codigos.cjs",
  clasificacion: "arquitectura/contratos/clasificacion.cjs",
  excepciones: "arquitectura/contratos/excepciones.cjs",
  retiros: "arquitectura/contratos/retiros.json",
  invariantes: "arquitectura/contratos/invariantes.cjs",
  evasiones: "arquitectura/contratos/evasiones.json",
  evasionesExternas: "arquitectura/contratos/evasiones-github.json",
  deudaRegistro: "arquitectura/deuda/registro.json",
  deudaConfiguracion: "arquitectura/deuda/configuracion.json",
  evaluarGate: "arquitectura/evaluar-gate.cjs",
  ci: ".github/workflows/ci.yml",
  paquete: "package.json",
});

const CAMPOS_DE_RETIRO = Object.freeze(["id", "motivo", "responsable", "aprobadoPor", "creada"]);

const TIPOS_DE_DETECTOR = Object.freeze(["uso", "definicion"]);

const RESULTADOS_QUE_NO_SON_VERDE = Object.freeze(["failure", "skipped", "cancelled"]);

const JOB_DEL_GUARDIAN = "guardian";

const JOB_DEL_GATE = "gate";

const orden = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

const esObjeto = (valor) => typeof valor === "object" && valor !== null && !Array.isArray(valor);

const esTexto = (valor) => typeof valor === "string" && valor.trim() !== "";

const listaOVacia = (valor) => (Array.isArray(valor) ? valor : []);

const faltantes = (deBase, delPr) => deBase.filter((elemento) => !delPr.includes(elemento));

const tiene = (seccion) => seccion !== undefined && seccion.valor !== undefined;

const hallazgo = (codigo, archivo, motivo, correccion, extra = {}) => ({
  codigo,
  archivo,
  contrato: extra.contrato ?? null,
  motivo,
  correccion,
  ...(extra.donde === undefined ? {} : { donde: extra.donde }),
  ...(extra.linea === undefined ? {} : { linea: extra.linea }),
});

/** `a.b.c` es estrictamente mayor que `x.y.z` (numérico, por tramos). Una versión mal formada no es mayor. */
function versionMayor(nueva, vieja) {
  const partes = (version) =>
    /^\d+\.\d+\.\d+$/.test(String(version)) ? String(version).split(".").map(Number) : null;
  const n = partes(nueva);
  const v = partes(vieja);
  if (n === null || v === null) return false;
  // Los dos tienen exactamente tres tramos (lo asegura la regex): el primero que difiere decide.
  for (const [i, tramo] of n.entries()) {
    if (tramo > v[i]) return true;
    if (tramo < v[i]) return false;
  }
  return false;
}

// ---------------------------------------------------------------------------------------------
// Lectura de texto: ci.yml, retiros.json, package.json, constantes de rigor.
// ---------------------------------------------------------------------------------------------

module.exports = {
  ARCHIVOS,
  CAMPOS_DE_RETIRO,
  TIPOS_DE_DETECTOR,
  RESULTADOS_QUE_NO_SON_VERDE,
  JOB_DEL_GUARDIAN,
  JOB_DEL_GATE,
  orden,
  esObjeto,
  esTexto,
  listaOVacia,
  faltantes,
  tiene,
  hallazgo,
  versionMayor,
};
