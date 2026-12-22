/** Invariante I2 de la matriz (ver `../invariantes.cjs`). */
const { GUARDIAN, DECLARACIONES, PRUEBAS } = require("./comun.cjs");

module.exports = [
  {
    id: "I2",
    enunciado: "Toda unidad declara sus contratos (o declara que no tiene).",
    elementos: {
      aplica: [`${DECLARACIONES}#leerDeclaraciones`, `${DECLARACIONES}#descubrirUnidades`],
      define: ["<unidad>/contratos.json de cada unidad", `${DECLARACIONES}#unidadDe`],
      parametriza: [`${DECLARACIONES}#GRUPOS_FIJOS`, `${DECLARACIONES}#CAMPOS_PERMITIDOS`],
      hacePosible: [`${GUARDIAN}#ejecutar`, "npm run guardian", `${PRUEBAS}`],
    },
    codigosDeFalla: [
      "unidad-sin-declaracion",
      "declaracion-invalida",
      "declara-contrato-inexistente",
      "ruta-sin-clase",
    ],
    mutaciones: [
      {
        id: "I2-borrar-la-declaracion",
        tipo: "eliminacion",
        objetivo: "repo",
        descripcion: "Se borra el `contratos.json` del módulo `empresas`.",
        esperado: {
          codigo: "unidad-sin-declaracion",
          archivo: "src/modulos/empresas/contratos.json",
          linea: 1,
        },
      },
      {
        id: "I2-noUsa-vacio",
        tipo: "alteracion",
        objetivo: "repo",
        descripcion: "La declaración de `apps/plataforma` queda con `noUsa` vacío.",
        esperado: {
          codigo: "declaracion-invalida",
          archivo: "apps/plataforma/contratos.json",
          linea: 3,
          contieneMotivo: "noUsa",
        },
      },
      {
        id: "I2-usa-y-noUsa-a-la-vez",
        tipo: "alteracion",
        objetivo: "repo",
        descripcion: "La declaración de `empresas` trae `usa` con un contrato y también `noUsa`.",
        esperado: {
          codigo: "declaracion-invalida",
          archivo: "src/modulos/empresas/contratos.json",
          linea: 5,
          contieneMotivo: "excluyentes",
        },
      },
      {
        id: "I2-id-inexistente",
        tipo: "alteracion",
        objetivo: "repo",
        descripcion: "`apps/web` declara usar un contrato que no está en el registro.",
        esperado: {
          codigo: "declara-contrato-inexistente",
          archivo: "apps/web/contratos.json",
          linea: 5,
          contrato: "no-existe",
        },
      },
      {
        id: "I2-declaracion-fuera-de-la-raiz-de-la-unidad",
        tipo: "alteracion",
        objetivo: "repo",
        descripcion: "El `contratos.json` de `src/capacidades` se mueve a una subcarpeta.",
        esperado: {
          codigo: "unidad-sin-declaracion",
          archivo: "src/capacidades/contratos.json",
          linea: 1,
        },
      },
      {
        id: "I2-id-repetido-en-usa",
        tipo: "duplicacion",
        objetivo: "repo",
        descripcion: "`empresas` declara dos veces el mismo contrato en `usa`.",
        esperado: {
          codigo: "declaracion-invalida",
          archivo: "src/modulos/empresas/contratos.json",
          linea: 2,
          contieneMotivo: "repite",
        },
      },
      {
        id: "I2-unidad-nueva-sin-declaracion",
        tipo: "desconexion",
        objetivo: "repo",
        descripcion:
          "Aparece el módulo `nuevo` (con su regla de clase) sin que nadie cree su `contratos.json`.",
        esperado: {
          codigo: "unidad-sin-declaracion",
          archivo: "src/modulos/nuevo/contratos.json",
          linea: 1,
        },
      },
      {
        id: "I2-unidad-con-solo-documentos",
        tipo: "exclusion",
        objetivo: "repo",
        descripcion:
          "Una carpeta nueva de módulo trae solo un README (clase docs, excluida): excluir el análisis no la exime de declarar.",
        esperado: {
          codigo: "unidad-sin-declaracion",
          archivo: "src/modulos/solo-docs/contratos.json",
          linea: 1,
        },
      },
      {
        id: "I2-archivo-suelto-fuera-de-toda-unidad",
        tipo: "elusion",
        objetivo: "repo",
        descripcion:
          "Un archivo con uso real se deja suelto en `apps/` (sin carpeta de app) para que ninguna unidad responda por él.",
        esperado: { codigo: "ruta-sin-clase", archivo: "apps/suelto.css", linea: 1 },
      },
    ],
  },
];
