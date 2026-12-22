/** Invariante I4 de la matriz (ver `../invariantes.cjs`). */
const { COMPARACION, REGISTRO, VIGILANCIA, PRUEBAS } = require("./comun.cjs");

module.exports = [
  {
    id: "I4",
    enunciado: "Cada contrato tiene una única fuente de verdad.",
    elementos: {
      aplica: [
        `${COMPARACION}#comparar (definicion-fuera-de-la-fuente, contrato-sin-fuente)`,
        `${REGISTRO}#validarDefinicion (todo contrato tiene un detector de definicion)`,
      ],
      define: ["contrato.fuenteDeVerdad en contratos.cjs", "el archivo que la contiene"],
      parametriza: [
        "detectores de tipo `definicion` de cada contrato",
        "detector.clases",
        "contrato.sinDetectorDeDefinicion (la ausencia declarada, con motivo)",
      ],
      hacePosible: [
        `${REGISTRO}#cargarRegistro`,
        `${VIGILANCIA}#chequearContratos (sin-definicion-nueva)`,
        "npm run guardian",
        `${PRUEBAS}`,
      ],
    },
    codigosDeFalla: ["definicion-fuera-de-la-fuente", "contrato-sin-fuente", "registro-invalido"],
    mutaciones: [
      {
        id: "I4-borrar-la-fuente",
        tipo: "eliminacion",
        objetivo: "repo",
        descripcion: "Se borra el archivo `tokens.css`, la fuente de verdad del contrato.",
        esperado: {
          codigo: "contrato-sin-fuente",
          archivo: "apps/web/ui/tokens.css",
          linea: 1,
          contrato: "color-separador",
        },
      },
      {
        id: "I4-cambiar-la-exportacion",
        tipo: "alteracion",
        objetivo: "repo",
        descripcion: "El registro apunta a una variable que la fuente no define.",
        esperado: {
          codigo: "contrato-sin-fuente",
          archivo: "apps/web/ui/tokens.css",
          linea: 1,
          contrato: "color-separador",
          contieneMotivo: "--color-de-linea",
        },
      },
      {
        id: "I4-copiar-el-valor-en-otro-archivo",
        tipo: "duplicacion",
        objetivo: "repo",
        descripcion:
          "Se copia la definición de la variable en otra hoja de estilos de la misma app.",
        esperado: {
          codigo: "definicion-fuera-de-la-fuente",
          archivo: "apps/web/ui/Otra.module.css",
          linea: 2,
          contrato: "color-separador",
        },
      },
      {
        id: "I4-segunda-definicion-en-otra-unidad",
        tipo: "duplicacion",
        objetivo: "repo",
        descripcion: "Se define la variable también dentro de `apps/plataforma`.",
        esperado: {
          codigo: "definicion-fuera-de-la-fuente",
          archivo: "apps/plataforma/pantallas/Inicio.css",
          linea: 2,
          contrato: "color-separador",
        },
      },
      {
        id: "I4-fuente-apuntada-a-un-archivo-que-no-existe",
        tipo: "desconexion",
        objetivo: "repo",
        descripcion: "La fuente de verdad del registro apunta a un archivo que no existe.",
        esperado: {
          codigo: "contrato-sin-fuente",
          archivo: "apps/web/ui/otros-tokens.css",
          linea: 1,
          contrato: "color-separador",
        },
      },
      {
        id: "I4-quitar-el-detector-de-definicion",
        tipo: "desconexion",
        objetivo: "repo",
        descripcion:
          "Se saca del contrato el detector de `definicion` y se copia el valor en otro archivo: el registro ya no se acepta, así que la copia no pasa en silencio.",
        esperado: {
          codigo: "registro-invalido",
          archivo: "arquitectura/contratos/contratos.cjs",
          linea: 4,
          contieneMotivo: "«definicion»",
        },
      },
      {
        id: "I4-motivo-de-ausencia-de-definicion-vacio",
        tipo: "alteracion",
        objetivo: "repo",
        descripcion:
          "El contrato sin detector de definición declara `sinDetectorDeDefinicion` con una palabra suelta en vez de un motivo.",
        esperado: {
          codigo: "registro-invalido",
          archivo: "arquitectura/contratos/contratos.cjs",
          linea: 4,
          contieneMotivo: "sinDetectorDeDefinicion",
        },
      },
      {
        id: "I4-ausencia-declarada-con-un-detector-de-definicion",
        tipo: "duplicacion",
        objetivo: "repo",
        descripcion:
          "El contrato declara `sinDetectorDeDefinicion` y conserva su detector de `definicion`: la declaración es contradictoria.",
        esperado: {
          codigo: "registro-invalido",
          archivo: "arquitectura/contratos/contratos.cjs",
          linea: 4,
          contieneMotivo: "contradictorios",
        },
      },
      {
        id: "I4-silenciar-la-copia-con-una-exclusion-vencida",
        tipo: "exclusion",
        objetivo: "repo",
        descripcion:
          "La copia del valor se intenta esconder con una exclusión de ruta ya vencida: no excluye nada.",
        esperado: {
          codigo: "definicion-fuera-de-la-fuente",
          archivo: "apps/web/ui/Otra.module.css",
          linea: 2,
          contrato: "color-separador",
        },
      },
      {
        id: "I4-definicion-escondida-en-un-archivo-con-extension-de-binario",
        tipo: "elusion",
        objetivo: "repo",
        descripcion:
          "La copia del valor se escribe como texto dentro de un archivo `.png`: el detector tiene que leerlo igual, porque no es un binario de verdad.",
        esperado: {
          codigo: "definicion-fuera-de-la-fuente",
          archivo: "apps/web/ui/paleta.png",
          linea: 1,
          contrato: "color-separador",
        },
      },
      {
        id: "I4-definir-el-valor-por-un-camino-que-el-detector-no-conoce",
        tipo: "elusion",
        noAplica:
          "Es el límite documentado de todo detector de texto (detectores.cjs y contratos-arquitectonicos.md §3): una definición escrita de una forma que ningún detector reconoce no se ve. No es una decisión del guardián: se cubre con la prueba de navegador o de integración del contrato (G2/G3) y agregando el detector cuando aparece.",
      },
    ],
  },
];
