/** Invariante I10 de la matriz (ver `../invariantes.cjs`). */
const { ARCHIVO_DE_LA_MATRIZ, GUARDIAN, MECANISMO, VIGILANCIA, CI } = require("./comun.cjs");

module.exports = [
  {
    id: "I10",
    enunciado:
      "La matriz está completa y conectada: sin huecos entre lo que el guardián puede decir y lo que se prueba.",
    elementos: {
      aplica: [
        `${ARCHIVO_DE_LA_MATRIZ}#comprobarMatriz`,
        `${GUARDIAN}#comprobarUbicaciones (falla-sin-ubicacion, codigo-fuera-de-la-lista)`,
      ],
      define: [ARCHIVO_DE_LA_MATRIZ, "arquitectura/contratos/codigos.cjs#CODIGOS_DE_FALLA"],
      parametriza: [
        `${ARCHIVO_DE_LA_MATRIZ}#TIPOS_DE_MUTACION`,
        `${ARCHIVO_DE_LA_MATRIZ}#IDS_DE_INVARIANTES`,
      ],
      hacePosible: [
        "test/arquitectura/guardian-matriz.test.ts",
        `${MECANISMO}#escanearPruebasDelGuardian`,
        `${MECANISMO}#verificarVitestConfig`,
        `${VIGILANCIA}#chequearCodigos y #chequearInvariantes (la base vigila que la matriz solo crezca)`,
        `${CI} (job pruebas, requerido por el Gate)`,
      ],
    },
    codigosDeFalla: [
      "falla-sin-ubicacion",
      "codigo-fuera-de-la-lista",
      "matriz-invariante-mal-formado",
      "matriz-invariante-ausente",
      "matriz-mutacion-mal-formada",
      "matriz-codigo-desconocido",
      "matriz-codigo-sin-invariante",
      "matriz-codigo-sin-mutacion",
      "matriz-invariante-sin-tipos",
      "matriz-noaplica-sin-motivo",
      "matriz-id-repetido",
      "matriz-mutacion-sin-aplicador",
      "matriz-aplicador-huerfano",
      "vitest-excluye-pruebas",
      "prueba-saltada",
      "chequeo-borrado",
      "invariante-borrada",
      "mutacion-borrada",
    ],
    mutaciones: [
      {
        id: "I10-quitar-las-mutaciones-de-un-tipo",
        tipo: "eliminacion",
        objetivo: "matriz",
        descripcion: "Se quitan del catálogo todas las mutaciones de tipo `eliminacion` de I2.",
        esperado: {
          codigo: "matriz-invariante-sin-tipos",
          archivo: ARCHIVO_DE_LA_MATRIZ,
          lineaDe: 'id: "I2",',
          contieneMotivo: "eliminacion",
        },
      },
      {
        id: "I10-agregar-un-codigo-sin-invariante",
        tipo: "alteracion",
        objetivo: "matriz",
        descripcion: "Se agrega a `CODIGOS_DE_FALLA` un código que ningún invariante nombra.",
        esperado: {
          codigo: "matriz-codigo-sin-invariante",
          archivo: ARCHIVO_DE_LA_MATRIZ,
          lineaDe: "const INVARIANTES",
          contieneMotivo: "chequeo-nuevo-sin-invariante",
        },
      },
      {
        id: "I10-codigo-sin-mutacion-que-lo-espere",
        tipo: "alteracion",
        objetivo: "matriz",
        descripcion:
          "Se quitan todas las mutaciones que esperan `uso-sin-declarar`: el código sigue en I3 pero nada lo prueba.",
        esperado: {
          codigo: "matriz-codigo-sin-mutacion",
          archivo: ARCHIVO_DE_LA_MATRIZ,
          lineaDe: "const INVARIANTES",
          contieneMotivo: "uso-sin-declarar",
        },
      },
      {
        id: "I10-borrar-un-invariante",
        tipo: "eliminacion",
        objetivo: "matriz",
        descripcion: "Se borra el invariante I7 del catálogo.",
        esperado: {
          codigo: "matriz-invariante-ausente",
          archivo: ARCHIVO_DE_LA_MATRIZ,
          lineaDe: "const INVARIANTES",
          contieneMotivo: "I7",
        },
      },
      {
        id: "I10-invariante-sin-elementos",
        tipo: "alteracion",
        objetivo: "matriz",
        descripcion: "Un invariante pierde la lista de elementos que lo definen.",
        esperado: {
          codigo: "matriz-invariante-mal-formado",
          archivo: ARCHIVO_DE_LA_MATRIZ,
          lineaDe: 'id: "I3",',
          contieneMotivo: "elementos.define",
        },
      },
      {
        id: "I10-mutacion-sin-esperado",
        tipo: "alteracion",
        objetivo: "matriz",
        descripcion: "Una mutación pierde su `esperado`: no diría qué tiene que fallar.",
        esperado: {
          codigo: "matriz-mutacion-mal-formada",
          archivo: ARCHIVO_DE_LA_MATRIZ,
          lineaDe: 'id: "I1",',
          contieneMotivo: "esperado",
        },
      },
      {
        id: "I10-invariante-con-codigo-inexistente",
        tipo: "alteracion",
        objetivo: "matriz",
        descripcion: "Un invariante nombra un código que ningún chequeo emite.",
        esperado: {
          codigo: "matriz-codigo-desconocido",
          archivo: ARCHIVO_DE_LA_MATRIZ,
          lineaDe: 'id: "I1",',
          contieneMotivo: "codigo-que-no-existe",
        },
      },
      {
        id: "I10-noaplica-sin-motivo",
        tipo: "alteracion",
        objetivo: "matriz",
        descripcion: "Un `noAplica` queda con el motivo vacío.",
        esperado: {
          codigo: "matriz-noaplica-sin-motivo",
          archivo: ARCHIVO_DE_LA_MATRIZ,
          lineaDe: 'id: "I4",',
        },
      },
      {
        id: "I10-hallazgo-sin-linea",
        tipo: "alteracion",
        objetivo: "repo",
        descripcion:
          "Un chequeo nuevo emite una falla con archivo pero sin línea ni forma de calcularla.",
        esperado: {
          codigo: "falla-sin-ubicacion",
          archivo: "src/chequeo-nuevo.ts",
          linea: 1,
        },
      },
      {
        id: "I10-codigo-fuera-de-la-lista-cerrada",
        tipo: "alteracion",
        objetivo: "repo",
        descripcion:
          "Un chequeo nuevo emite una falla con un código que no está en la lista cerrada.",
        esperado: {
          codigo: "codigo-fuera-de-la-lista",
          archivo: "src/chequeo-nuevo.ts",
          linea: 1,
        },
      },
      {
        id: "I10-id-de-mutacion-repetido",
        tipo: "duplicacion",
        objetivo: "matriz",
        descripcion: "Dos mutaciones del catálogo comparten el mismo id.",
        esperado: {
          codigo: "matriz-id-repetido",
          archivo: ARCHIVO_DE_LA_MATRIZ,
          lineaDe: 'id: "I1",',
        },
      },
      {
        id: "I10-mutacion-sin-aplicador",
        tipo: "desconexion",
        objetivo: "matriz",
        descripcion: "Una mutación del catálogo queda sin su aplicador en las pruebas.",
        esperado: {
          codigo: "matriz-mutacion-sin-aplicador",
          archivo: ARCHIVO_DE_LA_MATRIZ,
          lineaDe: 'id: "I1",',
        },
      },
      {
        id: "I10-aplicador-sin-mutacion",
        tipo: "desconexion",
        objetivo: "matriz",
        descripcion:
          "Queda en las pruebas un aplicador de una mutación que el catálogo ya no declara.",
        esperado: {
          codigo: "matriz-aplicador-huerfano",
          archivo: ARCHIVO_DE_LA_MATRIZ,
          lineaDe: "const INVARIANTES",
          contieneMotivo: "mutacion-que-ya-no-existe",
        },
      },
      {
        id: "I10-excluir-la-matriz-en-vitest",
        tipo: "exclusion",
        objetivo: "vitest-config",
        descripcion:
          'Se agrega `exclude: ["test/arquitectura/guardian-matriz*"]` al proyecto de Node.',
        esperado: {
          codigo: "vitest-excluye-pruebas",
          archivo: "vitest.config.ts",
          lineaDe: "exclude:",
        },
      },
      {
        id: "I10-saltar-la-matriz",
        tipo: "elusion",
        objetivo: "pruebas-del-guardian",
        descripcion: "Una prueba de la propia matriz se marca `skip`.",
        esperado: {
          codigo: "prueba-saltada",
          archivo: "test/arquitectura/guardian-matriz.test.ts",
          lineaDe: "marca-de-la-matriz",
        },
      },
      // La versión anterior vigila que la matriz y los chequeos solo crezcan (probado con el
      // `invariantes.cjs` y el `codigos.cjs` REALES como base).
      {
        id: "I10-borrar-un-chequeo-del-guardian",
        tipo: "eliminacion",
        objetivo: "base-y-pr",
        descripcion: "El pull request borra un código de falla de `codigos.cjs` (un chequeo).",
        esperado: {
          codigo: "chequeo-borrado",
          archivo: "arquitectura/contratos/codigos.cjs",
          lineaDe: "const CODIGOS_DE_FALLA",
          contieneMotivo: "sin-rutas",
        },
      },
      {
        id: "I10-quitar-una-mutacion-del-catalogo-real",
        tipo: "eliminacion",
        objetivo: "base-y-pr",
        descripcion:
          "El pull request borra la mutación `I1-quitar-la-regla-de-una-carpeta` del `invariantes.cjs` real.",
        esperado: {
          codigo: "mutacion-borrada",
          archivo: ARCHIVO_DE_LA_MATRIZ,
          lineaDe: 'id: "I1",',
          contieneMotivo: "I1-quitar-la-regla-de-una-carpeta",
        },
      },
      {
        id: "I10-quitar-un-invariante-del-catalogo-real",
        tipo: "exclusion",
        objetivo: "base-y-pr",
        descripcion: "El pull request borra el invariante I7 entero del `invariantes.cjs` real.",
        esperado: {
          codigo: "invariante-borrada",
          archivo: ARCHIVO_DE_LA_MATRIZ,
          lineaDe: "const INVARIANTES",
          contieneMotivo: "I7",
        },
      },
    ],
  },
];
