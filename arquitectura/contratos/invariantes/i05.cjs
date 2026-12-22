/** Invariante I5 de la matriz (ver `../invariantes.cjs`). */
const { EXCEPCIONES, VIGILANCIA, PRUEBAS } = require("./comun.cjs");

module.exports = [
  {
    id: "I5",
    enunciado:
      "Las excepciones son acotadas (un archivo, una línea) y vigentes (60 días como máximo).",
    elementos: {
      aplica: [`${EXCEPCIONES}#aplicarExcepciones`, `${EXCEPCIONES}#problemasComunes`],
      define: ["arquitectura/contratos/excepciones.json"],
      parametriza: [
        `${EXCEPCIONES}#PLAZO_MAXIMO_DIAS`,
        `${EXCEPCIONES}#DIAS_DE_AVISO`,
        `${EXCEPCIONES}#CAMPOS_DE_EXCEPCION`,
      ],
      hacePosible: [
        "el reloj inyectable (`ahora`)",
        `${VIGILANCIA}#chequearRigor (el tope no sube y el aviso no baja)`,
        "npm run guardian",
        `${PRUEBAS}`,
      ],
    },
    codigosDeFalla: [
      "excepcion-invalida",
      "excepcion-vencida",
      "excepcion-plazo-excesivo",
      "excepcion-vence-antes-de-creada",
      "excepcion-creada-futura",
      "excepcion-ruta-no-exacta",
      "excepcion-huella-cambiada",
      "excepcion-obsoleta",
      "excepcion-contrato-inexistente",
      "no-usa-falso",
      "tope-de-excepciones-subio",
      "aviso-de-excepciones-bajo",
    ],
    mutaciones: [
      {
        id: "I5-campo-faltante",
        tipo: "eliminacion",
        objetivo: "repo",
        descripcion: "A la excepción le falta el campo `responsable`.",
        esperado: {
          codigo: "excepcion-invalida",
          archivo: "arquitectura/contratos/excepciones.json",
          linea: 2,
          contieneMotivo: "responsable",
        },
      },
      {
        id: "I5-excepcion-obsoleta",
        tipo: "eliminacion",
        objetivo: "repo",
        descripcion: "Se elimina el uso que la excepción silenciaba y la excepción queda.",
        esperado: {
          codigo: "excepcion-obsoleta",
          archivo: "arquitectura/contratos/excepciones.json",
          linea: 3,
        },
      },
      {
        id: "I5-vencida",
        tipo: "alteracion",
        objetivo: "repo",
        descripcion: "La excepción venció ayer respecto del reloj.",
        esperado: {
          codigo: "excepcion-vencida",
          archivo: "arquitectura/contratos/excepciones.json",
          linea: 11,
        },
      },
      {
        id: "I5-mas-de-60-dias",
        tipo: "alteracion",
        objetivo: "repo",
        descripcion: "La excepción dura 61 días entre `creada` y `vence`.",
        esperado: {
          codigo: "excepcion-plazo-excesivo",
          archivo: "arquitectura/contratos/excepciones.json",
          linea: 11,
        },
      },
      {
        id: "I5-creada-en-el-futuro",
        tipo: "alteracion",
        objetivo: "repo",
        descripcion: "La excepción dice haberse creado después de hoy.",
        esperado: {
          codigo: "excepcion-creada-futura",
          archivo: "arquitectura/contratos/excepciones.json",
          linea: 10,
        },
      },
      {
        id: "I5-vence-antes-de-creada",
        tipo: "alteracion",
        objetivo: "repo",
        descripcion: "El vencimiento de la excepción es anterior a su creación.",
        esperado: {
          codigo: "excepcion-vence-antes-de-creada",
          archivo: "arquitectura/contratos/excepciones.json",
          linea: 11,
        },
      },
      {
        id: "I5-la-huella-ya-no-coincide",
        tipo: "alteracion",
        objetivo: "repo",
        descripcion: "La línea silenciada cambia de texto: la huella aprobada ya no coincide.",
        esperado: {
          codigo: "excepcion-huella-cambiada",
          archivo: "arquitectura/contratos/excepciones.json",
          linea: 6,
        },
      },
      {
        id: "I5-comodin-en-la-ruta",
        tipo: "alteracion",
        objetivo: "repo",
        descripcion: "La ruta de la excepción pasa a ser una carpeta con comodín.",
        esperado: {
          codigo: "excepcion-ruta-no-exacta",
          archivo: "arquitectura/contratos/excepciones.json",
          linea: 5,
        },
      },
      {
        id: "I5-ampliar-el-alcance-a-otra-linea-igual",
        tipo: "duplicacion",
        objetivo: "repo",
        descripcion:
          "El archivo suma una segunda línea idéntica a la silenciada: la excepción cubre una sola.",
        esperado: {
          codigo: "no-usa-falso",
          archivo: "src/capacidades/permisos/separador.ts",
          linea: 2,
          contrato: "color-separador",
        },
      },
      {
        id: "I5-dos-excepciones-para-un-hallazgo",
        tipo: "duplicacion",
        objetivo: "repo",
        descripcion:
          "Se copia la excepción con otro id para silenciar el mismo hallazgo dos veces.",
        esperado: {
          codigo: "excepcion-huella-cambiada",
          archivo: "arquitectura/contratos/excepciones.json",
          linea: 17,
        },
      },
      {
        id: "I5-contrato-inexistente",
        tipo: "desconexion",
        objetivo: "repo",
        descripcion: "La excepción apunta a un contrato que no está en el registro.",
        esperado: {
          codigo: "excepcion-contrato-inexistente",
          archivo: "arquitectura/contratos/excepciones.json",
          linea: 4,
          contrato: "no-existe",
        },
      },
      {
        id: "I5-subir-el-tope-de-dias-de-las-excepciones",
        tipo: "alteracion",
        objetivo: "base-y-pr",
        descripcion:
          "El pull request sube `PLAZO_MAXIMO_DIAS` de 60 a 90: las excepciones durarían más de lo que decidió el dueño.",
        esperado: {
          codigo: "tope-de-excepciones-subio",
          archivo: "arquitectura/contratos/excepciones.cjs",
          lineaDe: "const PLAZO_MAXIMO_DIAS",
        },
      },
      {
        id: "I5-bajar-el-aviso-previo-al-vencimiento",
        tipo: "alteracion",
        objetivo: "base-y-pr",
        descripcion:
          "El pull request baja `DIAS_DE_AVISO` de 14 a 1: el aviso de vencimiento llegaría tarde.",
        esperado: {
          codigo: "aviso-de-excepciones-bajo",
          archivo: "arquitectura/contratos/excepciones.cjs",
          lineaDe: "const DIAS_DE_AVISO",
        },
      },
      {
        id: "I5-excluir-las-excepciones-del-control",
        tipo: "exclusion",
        noAplica:
          "Las excepciones no tienen un mecanismo de exclusión propio: lo que no se analiza se excluye con exclusiones.json, que tiene el mismo rigor y su propia protección (I6). No existe un camino por el cual una excepción quede fuera del control de vigencia.",
      },
      {
        id: "I5-renovar-sin-aprobacion-real",
        tipo: "elusion",
        noAplica:
          "Renovar una excepción vencida con fechas nuevas y el mismo aprobador es legítimo y queda registrado en `aprobadoPor`; el guardián no puede probar quién lo escribió (contratos-arquitectonicos.md §10, límites). La traba es el Gate y que el dueño ve cada excepción nueva en el PR, no una verificación del guardián.",
      },
    ],
  },
];
