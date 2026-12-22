/**
 * Registro REAL de contratos arquitectónicos de Pedernal-ERP. Cada contrato se agrega con el esquema de `registro.cjs` y obliga a
 * que las unidades que lo usan lo declaren en su `contratos.json`. Agregar, quitar o cambiar uno es maquinaria del guardián
 * («mergeá» del dueño). Todos llevan detector de `definicion`: la vigilancia de la base rechaza un contrato que declare no poder tenerlo.
 */
const { porPatron } = require("./detectores.cjs");

/** Dónde vive código de la aplicación. Las pruebas, las migraciones y la configuración no se analizan. */
const CODIGO = ["backend", "frontend", "scripts", "workers"];
/** Sin `scripts/`: ahí la zona se escribe como dato (configuración de un cliente) y en dos herramientas que no importan de `src`. */
const CODIGO_DE_LA_APLICACION = ["backend", "frontend", "workers"];

const POLITICA =
  "Cambiar la fuente, el detector o sacar el contrato va en un PR propio con el «mergeá» del dueño.";

const LIMITES_DEL_TEXTO =
  "Detector de texto, línea por línea: un comentario que nombre el identificador cuenta como uso, y no ve alias ni re-exportaciones.";

module.exports = [
  {
    id: "huella-canonica",
    version: "1.0.0",
    protege:
      "La forma canónica de la huella de idempotencia de plataforma, ya guardada en la base.",
    alcance: "El código que usa `huellaCanonica`.",
    incumplimiento:
      "Una segunda definición de `huellaCanonica`, o un uso sin declarar, o una declaración sin uso.",
    limites: `${LIMITES_DEL_TEXTO} No ve una copia con otro nombre.`,
    politicaDeCambio: POLITICA,
    fuenteDeVerdad: {
      archivo: "src/adaptadores/postgres/huella-canonica.ts",
      exportacion: "huellaCanonica",
    },
    deteccion: [
      porPatron({ tipo: "uso", clases: CODIGO, patron: /\bhuellaCanonica\b/ }),
      porPatron({
        tipo: "definicion",
        clases: CODIGO,
        patron: /\b(function\s+huellaCanonica\b|(const|let)\s+huellaCanonica\s*[=:])/,
      }),
    ],
    bloqueaDeclaracionFalsa: true,
  },
  {
    id: "desfase-de-argentina",
    version: "1.0.0",
    protege: "El día y la hora de Argentina (UTC-3) calculados desde un solo desfase.",
    alcance: "El código que usa las funciones o la constante de `instante-en-argentina`.",
    incumplimiento:
      "El desfase escrito a mano en otro archivo, o un uso sin declarar, o una declaración sin uso.",
    limites: `${LIMITES_DEL_TEXTO} No ve el desfase en horas sueltas ni el literal \`-03:00\`.`,
    politicaDeCambio: POLITICA,
    fuenteDeVerdad: {
      archivo: "src/primitivas/tiempo/instante-en-argentina.ts",
      exportacion: "DESFASE_DE_ARGENTINA_EN_MS",
    },
    deteccion: [
      porPatron({
        tipo: "uso",
        clases: CODIGO,
        patron: /\b(DESFASE_DE_ARGENTINA_EN_MS|diaCivilEnArgentina|instanteIsoEnArgentina)\b/,
      }),
      porPatron({
        tipo: "definicion",
        clases: CODIGO,
        patron: /\b3\s*\*\s*60\s*\*\s*60\s*\*\s*1_?000\b|\b3\s*\*\s*3_?600_?000\b|\b10_?800_?000\b/,
      }),
    ],
    bloqueaDeclaracionFalsa: true,
  },
  {
    id: "zona-de-argentina",
    version: "1.0.0",
    protege: "El nombre de la zona horaria de Argentina (`ZONA_DE_ARGENTINA`).",
    alcance: "El código que usa la constante.",
    incumplimiento:
      "El nombre de la zona entre comillas dobles en otro archivo, o un uso sin declarar, o una declaración sin uso.",
    limites: `${LIMITES_DEL_TEXTO} No ve la zona escrita dentro de un SQL (comillas simples) ni la definida en \`scripts/\`.`,
    politicaDeCambio: POLITICA,
    fuenteDeVerdad: {
      archivo: "src/primitivas/tiempo/fecha-civil-hasta-hoy.ts",
      exportacion: "ZONA_DE_ARGENTINA",
    },
    deteccion: [
      porPatron({ tipo: "uso", clases: CODIGO, patron: /\bZONA_DE_ARGENTINA\b/ }),
      porPatron({
        tipo: "definicion",
        clases: CODIGO_DE_LA_APLICACION,
        patron: /"America\/Argentina\/Buenos_Aires"/,
      }),
    ],
    bloqueaDeclaracionFalsa: true,
  },
];
