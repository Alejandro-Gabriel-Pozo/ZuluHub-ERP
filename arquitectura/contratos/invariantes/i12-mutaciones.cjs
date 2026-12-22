/** Segunda parte de las mutaciones de I12 (ver `i12.cjs`). */
const { CI, REGISTRO_DE_DEUDA, CONFIGURACION_DE_DEUDA, PAQUETE } = require("./comun.cjs");

module.exports = [
  {
    id: "I12-bajar-el-bloqueo-a-false",
    tipo: "alteracion",
    objetivo: "base-y-pr",
    descripcion:
      "La base tenía `bloqueaDeudaEnArchivoTocado: true` y el pull request lo deja en false.",
    esperado: {
      codigo: "deuda-bloqueo-aflojado",
      archivo: CONFIGURACION_DE_DEUDA,
      lineaDe: '"bloqueaDeudaEnArchivoTocado"',
    },
  },
  {
    id: "I12-archivo-grande-sin-registrar",
    tipo: "alteracion",
    objetivo: "deuda",
    descripcion:
      "Un archivo de código de 450 líneas (sobre el tope de 400) no tiene entrada en el registro.",
    esperado: { codigo: "deuda-sin-registrar", archivo: "src/grande.ts", linea: 401 },
  },
  {
    id: "I12-archivo-grande-crece-sobre-lo-registrado",
    tipo: "alteracion",
    objetivo: "deuda",
    descripcion:
      "Un archivo registrado con 450 líneas pasa a medir 460: el trinquete solo deja bajar.",
    esperado: { codigo: "deuda-archivo-crece", archivo: "src/grande.ts", linea: 451 },
  },
  {
    id: "I12-archivo-grande-crece-contra-la-base",
    tipo: "alteracion",
    objetivo: "deuda",
    descripcion:
      "El pull request agranda de 450 a 460 líneas un archivo grande y actualiza el tamaño del registro: la base lo ve.",
    esperado: { codigo: "deuda-total-sube", archivo: "src/grande.ts", linea: 451 },
  },
  {
    id: "I12-subir-el-tope-de-lineas",
    tipo: "alteracion",
    objetivo: "base-y-pr",
    descripcion: "El pull request sube `topeDeLineasPorArchivo` de 400 a 401.",
    esperado: {
      codigo: "deuda-tope-de-lineas-subio",
      archivo: CONFIGURACION_DE_DEUDA,
      lineaDe: '"topeDeLineasPorArchivo"',
    },
  },
  {
    id: "I12-excluir-un-archivo-del-tope",
    tipo: "exclusion",
    objetivo: "base-y-pr",
    descripcion:
      "El pull request agrega `src/otro.ts` a `excluidosDelTope` para que no cuente como archivo grande.",
    esperado: {
      codigo: "deuda-exclusion-nueva",
      archivo: CONFIGURACION_DE_DEUDA,
      lineaDe: '"ruta": "src/otro.ts"',
    },
  },
  {
    id: "I12-duplicar-el-id-de-una-entrada",
    tipo: "duplicacion",
    objetivo: "deuda",
    descripcion: "Dos entradas del registro comparten el mismo id.",
    esperado: {
      codigo: "deuda-entrada-invalida",
      archivo: REGISTRO_DE_DEUDA,
      lineaDe: { texto: '"id"', despuesDe: '"id": "ts-expect-error--a-ts"' },
      contieneMotivo: "repetido",
    },
  },
  {
    id: "I12-duplicar-un-marcador",
    tipo: "duplicacion",
    objetivo: "deuda",
    descripcion: "Se copia un `@ts-expect-error` de `a.ts` a otra línea del mismo archivo.",
    esperado: { codigo: "deuda-total-sube", archivo: "a.ts", linea: 3 },
  },
  {
    id: "I12-desconectar-el-script-deuda",
    tipo: "desconexion",
    objetivo: "base-y-pr",
    descripcion:
      "El script `deuda` del package.json pasa a `node arquitectura/deuda/deuda.cjs || true`.",
    esperado: { codigo: "script-deuda-desviado", archivo: PAQUETE, lineaDe: '"deuda"' },
  },
  {
    id: "I12-quitar-la-deuda-del-script-arquitectura",
    tipo: "desconexion",
    objetivo: "base-y-pr",
    descripcion: "Se quita `&& npm run deuda` del script `arquitectura`.",
    esperado: {
      codigo: "script-arquitectura-sin-deuda",
      archivo: PAQUETE,
      lineaDe: '"arquitectura"',
    },
  },
  {
    id: "I12-continue-on-error-en-el-paso-de-deuda",
    tipo: "desconexion",
    objetivo: "base-y-pr",
    descripcion: "El paso «Deuda técnica» agrega `continue-on-error: true`.",
    esperado: {
      codigo: "ci-deuda-con-salto",
      archivo: CI,
      lineaDe: { texto: "continue-on-error: true", despuesDe: "Deuda técnica (no crece" },
    },
  },
  {
    id: "I12-if-en-el-paso-de-deuda",
    tipo: "desconexion",
    objetivo: "base-y-pr",
    descripcion: "El paso «Deuda técnica» agrega `if: false`.",
    esperado: {
      codigo: "ci-deuda-con-salto",
      archivo: CI,
      lineaDe: { texto: "if: false", despuesDe: "Deuda técnica (no crece" },
    },
  },
  {
    id: "I12-borrar-el-paso-de-campos-del-ci",
    tipo: "eliminacion",
    objetivo: "base-y-pr",
    descripcion:
      "El pull request quita del job `guardian` el paso «Deuda de campos sin dato» (su presupuesto podría subir sin que la CI lo note).",
    esperado: { codigo: "ci-sin-paso-de-campos", archivo: CI, lineaDe: "  guardian:" },
  },
  {
    id: "I12-continue-on-error-en-el-paso-de-campos",
    tipo: "desconexion",
    objetivo: "base-y-pr",
    descripcion: "El paso «Deuda de campos sin dato» agrega `continue-on-error: true`.",
    esperado: {
      codigo: "ci-campos-con-salto",
      archivo: CI,
      lineaDe: { texto: "continue-on-error: true", despuesDe: "Deuda de campos sin dato (" },
    },
  },
  {
    id: "I12-if-en-el-paso-de-campos",
    tipo: "desconexion",
    objetivo: "base-y-pr",
    descripcion: "El paso «Deuda de campos sin dato» agrega `if: false`.",
    esperado: {
      codigo: "ci-campos-con-salto",
      archivo: CI,
      lineaDe: { texto: "if: false", despuesDe: "Deuda de campos sin dato (" },
    },
  },
  {
    id: "I12-borrar-las-pruebas-de-la-deuda",
    tipo: "desconexion",
    objetivo: "pruebas-del-guardian",
    descripcion:
      "Se borra `guardian-deuda-libro.test.ts`: las pruebas del libro de deuda no corren.",
    esperado: {
      codigo: "pruebas-del-guardian-borradas",
      archivo: "test/arquitectura/guardian-deuda-libro.test.ts",
      linea: 1,
    },
  },
  {
    id: "I12-excluir-un-archivo-del-analisis",
    tipo: "exclusion",
    noAplica:
      "El control no tiene exclusiones por configuración: analiza toda ruta versionada de las familias que conoce. Sacar un archivo del análisis es moverlo a una familia que no se analiza (.md, .txt) o ignorarlo en git, y eso es un límite declarado (la deuda no marcada no la ve ninguna máquina) que la batería de evasión registra como riesgo aceptado.",
  },
  {
    id: "I12-marcador-con-otra-capitalizacion",
    tipo: "elusion",
    objetivo: "deuda",
    descripcion: "El marcador se escribe `// ToDo: arreglar`: otra capitalización no lo esconde.",
    esperado: { codigo: "deuda-sin-registrar", archivo: "b.ts", linea: 1 },
  },
];
