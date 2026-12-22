/** Invariante I8 de la matriz (ver `../invariantes.cjs`). */
const { GUARDIAN, REGISTRO, VIGILANCIA, PRUEBAS } = require("./comun.cjs");

module.exports = [
  {
    id: "I8",
    enunciado: "El registro de contratos es válido y no se debilita en silencio.",
    elementos: {
      aplica: [`${REGISTRO}#cargarRegistro`, `${GUARDIAN}#ejecutar (registro-invalido)`],
      define: ["arquitectura/contratos/contratos.cjs", `${REGISTRO}#CAMPOS_DEL_CONTRATO`],
      parametriza: [`${REGISTRO}#PATRON_DE_ID`, `${REGISTRO}#PATRON_DE_VERSION`],
      hacePosible: [
        `comparación con la base (\`--base\` del guardián y ${VIGILANCIA}#chequearRetiros, #chequearContratos)`,
        "arquitectura/contratos/retiros.json (el retiro de un contrato es una decisión registrada)",
        "npm run guardian",
        `${PRUEBAS}`,
      ],
    },
    codigosDeFalla: [
      "registro-invalido",
      "declara-contrato-inexistente",
      "retiro-sin-registro",
      "retiro-invalido",
      "retiro-borrado",
      "detectores-perdidos",
      "clases-de-detector-perdidas",
      "fuente-cambiada-sin-version",
      "sin-definicion-nueva",
    ],
    mutaciones: [
      {
        id: "I8-campo-del-contrato-faltante",
        tipo: "eliminacion",
        objetivo: "repo",
        descripcion: "Al contrato le falta el campo `protege`.",
        esperado: {
          codigo: "registro-invalido",
          archivo: "arquitectura/contratos/contratos.cjs",
          linea: 4,
          contieneMotivo: "protege",
        },
      },
      {
        id: "I8-contrato-borrado-con-unidades-que-lo-declaran",
        tipo: "eliminacion",
        objetivo: "repo",
        descripcion:
          "Se borra `color-separador` del registro mientras `apps/web` y `empresas` lo declaran.",
        esperado: {
          codigo: "declara-contrato-inexistente",
          archivo: "apps/web/contratos.json",
          linea: 3,
          contrato: "color-separador",
        },
      },
      {
        id: "I8-contrato-borrado-junto-con-todas-sus-declaraciones",
        tipo: "eliminacion",
        objetivo: "base-y-pr",
        descripcion:
          "Dos árboles: la base trae un contrato real con sus declaraciones; el pull request borra el contrato del registro y su id de todas las declaraciones, y el árbol queda coherente (un solo árbol no lo ve: lo detecta la vigilancia de la versión anterior).",
        esperado: {
          codigo: "retiro-sin-registro",
          archivo: "arquitectura/contratos/contratos.cjs",
          lineaDe: "module.exports",
          contrato: "color-de-separadores",
        },
      },
      {
        id: "I8-retiro-registrado-sin-aprobacion",
        tipo: "alteracion",
        objetivo: "base-y-pr",
        descripcion:
          "El contrato se borra con una entrada en `retiros.json` a la que le falta `aprobadoPor`: el retiro no es una decisión registrada completa.",
        esperado: {
          codigo: "retiro-invalido",
          archivo: "arquitectura/contratos/retiros.json",
          linea: 2,
        },
      },
      {
        id: "I8-borrar-un-retiro-registrado",
        tipo: "eliminacion",
        objetivo: "base-y-pr",
        descripcion:
          "El pull request borra de `retiros.json` un retiro que la base ya registraba: el registro de retiros es histórico.",
        esperado: {
          codigo: "retiro-borrado",
          archivo: "arquitectura/contratos/retiros.json",
          linea: 1,
          contrato: "contrato-viejo",
        },
      },
      {
        id: "I8-perder-un-detector-de-uso",
        tipo: "eliminacion",
        objetivo: "base-y-pr",
        descripcion:
          "El pull request quita uno de los dos detectores de uso del contrato: reconocería menos usos que antes.",
        esperado: {
          codigo: "detectores-perdidos",
          archivo: "arquitectura/contratos/contratos.cjs",
          lineaDe: 'id: "color-de-separadores"',
          contrato: "color-de-separadores",
        },
      },
      {
        id: "I8-detector-que-deja-de-mirar-una-clase",
        tipo: "desconexion",
        objetivo: "base-y-pr",
        descripcion:
          "Un detector de uso del contrato deja de mirar la clase `backend`: un uso ahí ya no se vería.",
        esperado: {
          codigo: "clases-de-detector-perdidas",
          archivo: "arquitectura/contratos/contratos.cjs",
          lineaDe: 'id: "color-de-separadores"',
          contrato: "color-de-separadores",
          contieneMotivo: "backend",
        },
      },
      {
        id: "I8-cambiar-la-fuente-de-verdad-sin-subir-la-version",
        tipo: "alteracion",
        objetivo: "base-y-pr",
        descripcion:
          "El pull request apunta el contrato a otra variable sin subir su `version`: un cambio de fuente es un cambio de contrato.",
        esperado: {
          codigo: "fuente-cambiada-sin-version",
          archivo: "arquitectura/contratos/contratos.cjs",
          lineaDe: 'id: "color-de-separadores"',
          contrato: "color-de-separadores",
        },
      },
      {
        id: "I8-declarar-que-no-hay-detector-de-definicion",
        tipo: "elusion",
        objetivo: "base-y-pr",
        descripcion:
          "El pull request quita el detector de definición del contrato y declara `sinDetectorDeDefinicion` con un motivo: el registro lo acepta, la vigilancia de la versión anterior lo trata como debilitamiento.",
        esperado: {
          codigo: "sin-definicion-nueva",
          archivo: "arquitectura/contratos/contratos.cjs",
          lineaDe: 'id: "color-de-separadores"',
          contrato: "color-de-separadores",
        },
      },
      {
        id: "I8-version-mal-formada",
        tipo: "alteracion",
        objetivo: "repo",
        descripcion: "La versión del contrato deja de tener forma MAYOR.MENOR.PARCHE.",
        esperado: {
          codigo: "registro-invalido",
          archivo: "arquitectura/contratos/contratos.cjs",
          linea: 4,
          contieneMotivo: "version",
        },
      },
      {
        id: "I8-id-de-contrato-repetido",
        tipo: "duplicacion",
        objetivo: "repo",
        descripcion: "El mismo contrato se registra dos veces.",
        esperado: {
          codigo: "registro-invalido",
          archivo: "arquitectura/contratos/contratos.cjs",
          linea: 4,
          contieneMotivo: "repetido",
        },
      },
      {
        id: "I8-detector-que-no-es-una-funcion",
        tipo: "desconexion",
        objetivo: "repo",
        descripcion: "El detector queda con `reconoce` como un texto en vez de una función.",
        esperado: {
          codigo: "registro-invalido",
          archivo: "arquitectura/contratos/contratos.cjs",
          linea: 4,
          contieneMotivo: "función",
        },
      },
      {
        id: "I8-excluir-el-registro-del-analisis",
        tipo: "exclusion",
        noAplica:
          "El registro (`contratos.cjs`) es de la clase config y las únicas clases que se pueden excluir son generado y docs (I6): no hay forma válida de excluirlo, y su validación no depende de la exclusión de archivos (se carga y valida siempre).",
      },
      {
        id: "I8-registro-vaciado-con-unidades-que-declaran",
        tipo: "elusion",
        objetivo: "repo",
        descripcion:
          "El registro queda vacío (`[]`) mientras las unidades siguen declarando `usa`.",
        esperado: {
          codigo: "declara-contrato-inexistente",
          archivo: "apps/web/contratos.json",
          linea: 3,
          contrato: "color-separador",
        },
      },
    ],
  },
];
