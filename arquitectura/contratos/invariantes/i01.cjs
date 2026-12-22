/** Invariante I1 de la matriz (ver `../invariantes.cjs`). */
const { GUARDIAN, CLASIFICACION, VIGILANCIA, PRUEBAS } = require("./comun.cjs");

module.exports = [
  {
    id: "I1",
    enunciado: "Toda ruta versionada tiene exactamente una clase.",
    elementos: {
      aplica: [`${CLASIFICACION}#clasificar`, `${GUARDIAN}#ejecutar (clase-sin-rutas)`],
      define: [`${CLASIFICACION}#NIVELES`, `${CLASIFICACION}#CLASES`],
      parametriza: [
        `${CLASIFICACION}#CLASES_ESPERADAS`,
        `${CLASIFICACION}#CLASES_EXCLUIBLES`,
        `${CLASIFICACION}#PERMITIDO_EN_CLASE_EXCLUIDA`,
        `${CLASIFICACION}#EXTENSIONES_DE_CODIGO`,
      ],
      hacePosible: [
        "`git ls-files` (cargarDelRepo)",
        `${VIGILANCIA}#chequearClases (las clases esperadas no se reducen)`,
        "npm run guardian",
        `${PRUEBAS}`,
      ],
    },
    codigosDeFalla: [
      "regla-de-clasificacion-invalida",
      "ruta-sin-clase",
      "clasificacion-ambigua",
      "clase-sin-rutas",
      "codigo-en-clase-excluida",
      "clases-esperadas-reducidas",
    ],
    mutaciones: [
      {
        id: "I1-quitar-la-regla-de-una-carpeta",
        tipo: "eliminacion",
        objetivo: "repo",
        descripcion: "Se elimina de la tabla la regla de `src/modulos/empresas/**`.",
        esperado: {
          codigo: "ruta-sin-clase",
          archivo: "src/modulos/empresas/dominio/empresa.ts",
          linea: 1,
        },
      },
      {
        id: "I1-vaciar-una-clase-esperada",
        tipo: "eliminacion",
        objetivo: "repo",
        descripcion: "Se borran todos los archivos de la clase `scripts`.",
        esperado: {
          codigo: "clase-sin-rutas",
          archivo: CLASIFICACION,
          linea: 6,
          contieneMotivo: "«scripts»",
        },
      },
      {
        id: "I1-mover-codigo-fuera-de-las-reglas",
        tipo: "alteracion",
        objetivo: "repo",
        descripcion: "Una hoja de estilos se mueve a una carpeta que ninguna regla clasifica.",
        esperado: { codigo: "ruta-sin-clase", archivo: "herramientas/Linea.module.css", linea: 1 },
      },
      {
        id: "I1-renombrar-una-carpeta",
        tipo: "alteracion",
        objetivo: "repo",
        descripcion: "El módulo `empresas` se renombra a `sin_clasificar` con todo su contenido.",
        esperado: {
          codigo: "ruta-sin-clase",
          archivo: "src/modulos/sin_clasificar/dominio/empresa.ts",
          linea: 1,
        },
      },
      {
        id: "I1-duplicar-la-regla-con-otra-clase",
        tipo: "duplicacion",
        objetivo: "repo",
        descripcion:
          "Se agrega, en el mismo nivel, una regla que clasifica `empresas` como frontend.",
        esperado: {
          codigo: "clasificacion-ambigua",
          archivo: "src/modulos/empresas/dominio/empresa.ts",
          linea: 1,
        },
      },
      {
        id: "I1-regla-desconectada-de-su-carpeta",
        tipo: "desconexion",
        objetivo: "repo",
        descripcion:
          "El glob de la regla de `empresas` queda apuntando a una carpeta que no existe.",
        esperado: {
          codigo: "ruta-sin-clase",
          archivo: "src/modulos/empresas/dominio/empresa.ts",
          linea: 1,
        },
      },
      {
        id: "I1-clase-que-se-ignora-sin-exclusion",
        tipo: "exclusion",
        objetivo: "repo",
        descripcion:
          "Se agrega la clase `ignorada` (con su regla) para que `tmp/` no se analice, sin exclusión registrada.",
        esperado: {
          codigo: "regla-de-clasificacion-invalida",
          archivo: CLASIFICACION,
          linea: 12,
          contieneMotivo: "ignorada",
        },
      },
      {
        id: "I1-reclasificar-codigo-como-documentacion",
        tipo: "elusion",
        objetivo: "repo",
        descripcion:
          "La tabla de clasificación manda `src/capacidades/**` a la clase `docs` (excluida) mientras ahí se usa un contrato sin declararlo: el código saldría del análisis.",
        esperado: {
          codigo: "codigo-en-clase-excluida",
          archivo: "src/capacidades/permisos/separador.ts",
          linea: 1,
        },
      },
      {
        id: "I1-reclasificar-un-script-como-generado",
        tipo: "alteracion",
        objetivo: "repo",
        descripcion: "La regla de `scripts/**` pasa a la clase `generado` (excluida).",
        esperado: { codigo: "codigo-en-clase-excluida", archivo: "scripts/migrar.ts", linea: 1 },
      },
      {
        id: "I1-codigo-escondido-en-la-carpeta-de-documentos",
        tipo: "elusion",
        objetivo: "repo",
        descripcion:
          "Un script `.sh` se agrega bajo `.claude/`, que la tabla clasifica como `docs` (excluida).",
        esperado: {
          codigo: "codigo-en-clase-excluida",
          archivo: ".claude/hooks/ejecutar.sh",
          linea: 1,
        },
      },
      {
        id: "I1-archivo-binario-en-una-clase-excluida",
        tipo: "alteracion",
        objetivo: "repo",
        descripcion:
          "Un archivo que no es documento (una imagen) se agrega bajo `.claude/`: tampoco es de un tipo permitido en una clase excluida.",
        esperado: { codigo: "codigo-en-clase-excluida", archivo: ".claude/imagen.png", linea: 1 },
      },
      {
        id: "I1-dejar-de-esperar-una-clase",
        tipo: "exclusion",
        objetivo: "base-y-pr",
        descripcion:
          "El pull request saca `scripts` de `CLASES_ESPERADAS`: si la clase quedara vacía, el guardián diría «pasó» sin haber mirado nada de ella.",
        esperado: {
          codigo: "clases-esperadas-reducidas",
          archivo: CLASIFICACION,
          lineaDe: "const CLASES_ESPERADAS",
        },
      },
    ],
  },
];
