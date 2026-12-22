/** Invariante I6 de la matriz (ver `../invariantes.cjs`). */
const { GUARDIAN, CLASIFICACION, EXCEPCIONES, VIGILANCIA, PRUEBAS } = require("./comun.cjs");

module.exports = [
  {
    id: "I6",
    enunciado: "Lo que no se analiza está excluido de forma explícita y temporal.",
    elementos: {
      aplica: [
        `${EXCEPCIONES}#procesarExclusiones`,
        `${GUARDIAN}#ejecutar (detector-en-clase-excluida)`,
      ],
      define: ["arquitectura/contratos/exclusiones.json"],
      parametriza: [
        `${CLASIFICACION}#CLASES_EXCLUIBLES`,
        `${EXCEPCIONES}#PLAZO_MAXIMO_DIAS`,
        `${EXCEPCIONES}#CAMPOS_DE_EXCLUSION_DE_CLASE`,
      ],
      hacePosible: [
        "el informe (`exclusiones`, `clases[*].excluidas`)",
        `${CLASIFICACION}#revisarClasesExcluidas (lo que una clase excluida puede contener)`,
        `${VIGILANCIA}#chequearClases (las clases excluibles y lo permitido en ellas no se amplían)`,
        "npm run guardian",
        `${PRUEBAS}`,
      ],
    },
    codigosDeFalla: [
      "excepcion-invalida",
      "excepcion-vencida",
      "excepcion-plazo-excesivo",
      "excepcion-ruta-no-exacta",
      "excepcion-huella-cambiada",
      "excepcion-obsoleta",
      "detector-en-clase-excluida",
      "codigo-en-clase-excluida",
      "clases-excluibles-ampliadas",
      "extensiones-permitidas-ampliadas",
    ],
    mutaciones: [
      {
        id: "I6-exclusion-sin-motivo",
        tipo: "eliminacion",
        objetivo: "repo",
        descripcion: "A una exclusión de clase le falta el `motivo`.",
        esperado: {
          codigo: "excepcion-invalida",
          archivo: "arquitectura/contratos/exclusiones.json",
          linea: 2,
          contieneMotivo: "motivo",
        },
      },
      {
        id: "I6-vaciar-las-exclusiones",
        tipo: "eliminacion",
        objetivo: "repo",
        descripcion:
          "Se vacía `exclusiones.json`: se analiza más, y eso NO es una falla (el guardián solo exige explicitar lo que se deja afuera).",
        esperado: { pasa: true },
      },
      {
        id: "I6-exclusion-sin-aprobacion",
        tipo: "alteracion",
        objetivo: "repo",
        descripcion: "Una exclusión queda con `aprobadoPor` vacío.",
        esperado: {
          codigo: "excepcion-invalida",
          archivo: "arquitectura/contratos/exclusiones.json",
          linea: 8,
          contieneMotivo: "aprobadoPor",
        },
      },
      {
        id: "I6-excluir-una-clase-no-permitida",
        tipo: "alteracion",
        objetivo: "repo",
        descripcion: "Una exclusión saca del análisis la clase `backend`.",
        esperado: {
          codigo: "excepcion-invalida",
          archivo: "arquitectura/contratos/exclusiones.json",
          linea: 5,
          contieneMotivo: "backend",
        },
      },
      {
        id: "I6-exclusion-vencida",
        tipo: "alteracion",
        objetivo: "repo",
        descripcion: "La exclusión de `docs` venció respecto del reloj.",
        esperado: {
          codigo: "excepcion-vencida",
          archivo: "arquitectura/contratos/exclusiones.json",
          linea: 20,
        },
      },
      {
        id: "I6-exclusion-de-mas-de-60-dias",
        tipo: "alteracion",
        objetivo: "repo",
        descripcion: "La exclusión de `generado` dura más de 60 días.",
        esperado: {
          codigo: "excepcion-plazo-excesivo",
          archivo: "arquitectura/contratos/exclusiones.json",
          linea: 10,
        },
      },
      {
        id: "I6-misma-clase-excluida-dos-veces",
        tipo: "duplicacion",
        objetivo: "repo",
        descripcion: "La clase `generado` se excluye con dos entradas.",
        esperado: {
          codigo: "excepcion-invalida",
          archivo: "arquitectura/contratos/exclusiones.json",
          linea: 25,
          contieneMotivo: "ya está excluida",
        },
      },
      {
        id: "I6-exclusion-de-un-archivo-que-ya-no-existe",
        tipo: "desconexion",
        objetivo: "repo",
        descripcion: "Una exclusión de archivo apunta a una ruta que ya no está versionada.",
        esperado: {
          codigo: "excepcion-obsoleta",
          archivo: "arquitectura/contratos/exclusiones.json",
          linea: 23,
        },
      },
      {
        id: "I6-detector-sobre-una-clase-excluida",
        tipo: "desconexion",
        objetivo: "repo",
        descripcion: "Un detector declara la clase `docs`, que está excluida: nunca vería nada.",
        esperado: {
          codigo: "detector-en-clase-excluida",
          archivo: "arquitectura/contratos/contratos.cjs",
          linea: 4,
          contrato: "color-separador",
        },
      },
      {
        id: "I6-exclusion-de-archivo-con-la-huella-vieja",
        tipo: "exclusion",
        objetivo: "repo",
        descripcion:
          "Se excluye un archivo exacto con la huella de una versión anterior: el archivo cambió después de aprobarse.",
        esperado: {
          codigo: "excepcion-huella-cambiada",
          archivo: "arquitectura/contratos/exclusiones.json",
          linea: 26,
        },
      },
      {
        id: "I6-ampliar-las-clases-que-se-pueden-excluir",
        tipo: "exclusion",
        objetivo: "base-y-pr",
        descripcion:
          "El pull request agrega `backend` a `CLASES_EXCLUIBLES`: una exclusión podría sacar el código del servidor del análisis.",
        esperado: {
          codigo: "clases-excluibles-ampliadas",
          archivo: CLASIFICACION,
          lineaDe: "const CLASES_EXCLUIBLES",
          contieneMotivo: "backend",
        },
      },
      {
        id: "I6-ampliar-lo-permitido-en-una-clase-excluida",
        tipo: "exclusion",
        objetivo: "base-y-pr",
        descripcion:
          "El pull request agrega la extensión `.ts` a lo permitido en la clase `docs` para poder esconder código ahí.",
        esperado: {
          codigo: "extensiones-permitidas-ampliadas",
          archivo: CLASIFICACION,
          lineaDe: "const PERMITIDO_EN_CLASE_EXCLUIDA",
          contieneMotivo: "docs → extension:.ts",
        },
      },
      {
        id: "I6-exclusion-con-comodin",
        tipo: "elusion",
        objetivo: "repo",
        descripcion:
          "Se intenta esquivar el análisis de `apps/web` con una exclusión de ruta con comodín.",
        esperado: {
          codigo: "excepcion-ruta-no-exacta",
          archivo: "arquitectura/contratos/exclusiones.json",
          linea: 25,
        },
      },
    ],
  },
];
