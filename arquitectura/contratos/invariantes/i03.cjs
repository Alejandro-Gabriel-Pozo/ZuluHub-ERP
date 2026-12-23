/** Invariante I3 de la matriz (ver `../invariantes.cjs`). */
const { GUARDIAN, COMPARACION, REGISTRO, PRUEBAS } = require("./comun.cjs");

module.exports = [
  {
    id: "I3",
    enunciado:
      "La declaración de cada unidad coincide con el uso real que detectan los detectores.",
    elementos: {
      aplica: [`${COMPARACION}#comparar`, `${GUARDIAN}#ejecutar (detector-sin-rutas)`],
      define: ["<unidad>/contratos.json (usa / noUsa)", "contratos.cjs#deteccion de cada contrato"],
      parametriza: [
        "detector.clases de cada detector",
        "contrato.bloqueaDeclaracionFalsa",
        "arquitectura/contratos/detectores.cjs#porPatron",
      ],
      hacePosible: [`${REGISTRO}#cargarRegistro`, "npm run guardian", `${PRUEBAS}`],
    },
    codigosDeFalla: [
      "uso-sin-declarar",
      "no-usa-falso",
      "declaracion-falsa",
      "detector-invalido",
      "registro-invalido",
    ],
    mutaciones: [
      {
        id: "I3-quitar-el-id-de-usa",
        tipo: "eliminacion",
        objetivo: "repo",
        descripcion: "`apps/web` deja de declarar `color-separador`, que sigue usando.",
        esperado: {
          codigo: "uso-sin-declarar",
          archivo: "apps/web/ui/Linea.module.css",
          linea: 1,
          contrato: "color-separador",
        },
      },
      {
        id: "I3-vaciar-el-detector",
        tipo: "eliminacion",
        objetivo: "repo",
        descripcion: "Un contrato queda sin ningún detector (regla central sin detector).",
        esperado: {
          codigo: "registro-invalido",
          archivo: "arquitectura/contratos/contratos.cjs",
          linea: 4,
          contieneMotivo: "deteccion",
        },
      },
      {
        id: "I3-noUsa-con-uso-real",
        tipo: "alteracion",
        objetivo: "repo",
        descripcion: "`empresas` declara que no usa nada y sigue usando un contrato.",
        esperado: {
          codigo: "no-usa-falso",
          archivo: "src/modulos/empresas/dominio/separador.ts",
          linea: 1,
          contrato: "color-separador",
        },
      },
      {
        id: "I3-declarar-sin-uso",
        tipo: "alteracion",
        objetivo: "repo",
        descripcion: "`empresas` declara un contrato que no usa.",
        esperado: {
          codigo: "declaracion-falsa",
          archivo: "src/modulos/empresas/contratos.json",
          linea: 4,
          contrato: "radio-unico",
        },
      },
      {
        id: "I3-mover-el-uso-a-una-clase-no-mirada",
        tipo: "alteracion",
        objetivo: "repo",
        descripcion:
          "El único uso de `empresas` pasa a un archivo de pruebas, una clase que los detectores no miran.",
        esperado: {
          codigo: "declaracion-falsa",
          archivo: "src/modulos/empresas/contratos.json",
          linea: 3,
          contrato: "color-separador",
        },
      },
      {
        id: "I3-detector-que-lanza-un-error",
        tipo: "alteracion",
        objetivo: "repo",
        descripcion: "El detector de uso de un contrato lanza un error al leer un archivo.",
        esperado: {
          codigo: "detector-invalido",
          archivo: "arquitectura/contratos/contratos.cjs",
          linea: 4,
          contrato: "color-separador",
        },
      },
      {
        id: "I3-detector-con-linea-fuera-del-archivo",
        tipo: "alteracion",
        objetivo: "repo",
        descripcion: "El detector de uso devuelve una línea que el archivo no tiene.",
        esperado: {
          codigo: "detector-invalido",
          archivo: "arquitectura/contratos/contratos.cjs",
          linea: 4,
          contrato: "color-separador",
        },
      },
      {
        id: "I3-detector-que-nunca-reconoce",
        tipo: "alteracion",
        objetivo: "repo",
        descripcion:
          "El detector de uso queda como una función que siempre devuelve una lista vacía.",
        esperado: {
          codigo: "declaracion-falsa",
          archivo: "src/modulos/empresas/contratos.json",
          linea: 3,
          contrato: "color-separador",
        },
      },
      {
        id: "I3-copiar-el-uso-a-una-unidad-que-no-declara",
        tipo: "duplicacion",
        objetivo: "repo",
        descripcion: "Se copia el uso a `src/capacidades`, que declara no depender de nada.",
        esperado: {
          codigo: "no-usa-falso",
          archivo: "src/capacidades/permisos/separador.ts",
          linea: 1,
          contrato: "color-separador",
        },
      },
      {
        id: "I3-desconectar-el-detector-de-las-clases-del-uso",
        tipo: "desconexion",
        objetivo: "repo",
        descripcion:
          "El detector de uso pasa a mirar solo la clase `pruebas`, donde no vive ningún uso.",
        esperado: {
          codigo: "declaracion-falsa",
          archivo: "src/modulos/empresas/contratos.json",
          linea: 3,
          contrato: "color-separador",
        },
      },
      {
        id: "I3-detector-sin-clases",
        tipo: "desconexion",
        objetivo: "repo",
        descripcion: "Un detector se registra sin ninguna clase: no leería nada.",
        esperado: {
          codigo: "registro-invalido",
          archivo: "arquitectura/contratos/contratos.cjs",
          linea: 4,
          contieneMotivo: "clases",
        },
      },
      {
        id: "I3-excluir-el-archivo-que-usa",
        tipo: "exclusion",
        objetivo: "repo",
        descripcion:
          "Se excluye (con una exclusión válida) el único archivo donde `apps/web` usa `radio-unico`.",
        esperado: {
          codigo: "declaracion-falsa",
          archivo: "apps/web/contratos.json",
          linea: 4,
          contrato: "radio-unico",
        },
      },
      {
        id: "I3-escribir-el-uso-por-un-camino-que-el-detector-no-reconoce",
        tipo: "elusion",
        objetivo: "repo",
        descripcion:
          "El uso de `radio-unico` se reescribe con espacios dentro del `var( )`, que el detector no reconoce.",
        esperado: {
          codigo: "declaracion-falsa",
          archivo: "apps/web/contratos.json",
          linea: 4,
          contrato: "radio-unico",
        },
      },
    ],
  },
];
