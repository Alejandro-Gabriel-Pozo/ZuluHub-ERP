/** Constantes de la matriz de invariantes: tipos, objetivos, ids y las rutas que las partes nombran. */

const ARCHIVO_DE_LA_MATRIZ = "arquitectura/contratos/invariantes.cjs";
const TIPOS_DE_MUTACION = Object.freeze([
  "eliminacion",
  "alteracion",
  "duplicacion",
  "desconexion",
  "exclusion",
  "elusion",
]);
const OBJETIVOS = Object.freeze([
  "repo",
  "package-json",
  "workflow",
  "vitest-config",
  "pruebas-del-guardian",
  "informe",
  "canario",
  "matriz",
  "evasion",
  "base-y-pr",
  "deuda",
]);
const IDS_DE_INVARIANTES = Object.freeze([
  "I1",
  "I2",
  "I3",
  "I4",
  "I5",
  "I6",
  "I7",
  "I8",
  "I9",
  "I10",
  "I11",
  "I12",
]);
const CLAVES_DE_ELEMENTOS = Object.freeze(["aplica", "define", "parametriza", "hacePosible"]);
const LARGO_MINIMO_DEL_MOTIVO = 20;

const GUARDIAN = "arquitectura/contratos/guardian.cjs";
const CLASIFICACION = "arquitectura/contratos/clasificacion.cjs";
const DECLARACIONES = "arquitectura/contratos/declaraciones.cjs";
const COMPARACION = "arquitectura/contratos/comparacion.cjs";
const EXCEPCIONES = "arquitectura/contratos/excepciones.cjs";
const REGISTRO = "arquitectura/contratos/registro.cjs";
const MECANISMO = "arquitectura/contratos/verificar-mecanismo.cjs";
const VIGILANCIA = "arquitectura/contratos/no-debilitar.cjs";
const EVASIONES = "arquitectura/contratos/evasiones.cjs";
const CATALOGO_DE_EVASION = "arquitectura/contratos/evasiones.json";
const CI = ".github/workflows/ci.yml";
const PRUEBAS = "test/arquitectura/guardian-*.test.ts";
const DEUDA = "arquitectura/deuda/deuda.cjs";
const LIBRO_DE_DEUDA = "arquitectura/deuda/libro.cjs";
const ANTES_Y_DESPUES = "arquitectura/deuda/antes-y-despues.cjs";
const MARCADORES = "arquitectura/deuda/marcadores.cjs";
const TAMANO_DE_ARCHIVOS = "arquitectura/deuda/tamano.cjs";
const ENTRADAS_DE_DEUDA = "arquitectura/deuda/entradas.cjs";
const REGISTRO_DE_DEUDA = "arquitectura/deuda/registro.json";
const CONFIGURACION_DE_DEUDA = "arquitectura/deuda/configuracion.json";
const PAQUETE = "package.json";

module.exports = {
  ARCHIVO_DE_LA_MATRIZ,
  TIPOS_DE_MUTACION,
  OBJETIVOS,
  IDS_DE_INVARIANTES,
  CLAVES_DE_ELEMENTOS,
  LARGO_MINIMO_DEL_MOTIVO,
  GUARDIAN,
  CLASIFICACION,
  DECLARACIONES,
  COMPARACION,
  EXCEPCIONES,
  REGISTRO,
  MECANISMO,
  VIGILANCIA,
  EVASIONES,
  CATALOGO_DE_EVASION,
  CI,
  PRUEBAS,
  DEUDA,
  LIBRO_DE_DEUDA,
  ANTES_Y_DESPUES,
  MARCADORES,
  TAMANO_DE_ARCHIVOS,
  ENTRADAS_DE_DEUDA,
  REGISTRO_DE_DEUDA,
  CONFIGURACION_DE_DEUDA,
  PAQUETE,
};
