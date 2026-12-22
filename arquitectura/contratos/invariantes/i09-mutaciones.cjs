/** Segunda parte de las mutaciones de I9 (ver `i09.cjs`). */
const { GUARDIAN, CI } = require("./comun.cjs");

module.exports = [
  {
    id: "I9-excluir-las-pruebas-del-guardian-en-vitest",
    tipo: "exclusion",
    objetivo: "vitest-config",
    descripcion: 'Se agrega `exclude: ["test/arquitectura/guardian-*"]` al proyecto de Node.',
    esperado: {
      codigo: "vitest-excluye-pruebas",
      archivo: "vitest.config.ts",
      lineaDe: "exclude:",
    },
  },
  {
    id: "I9-job-solo-en-un-evento",
    tipo: "exclusion",
    objetivo: "workflow",
    descripcion:
      "El trabajo `pruebas` pasa a correr solo en `workflow_dispatch`: nunca correría en un pull request.",
    esperado: { codigo: "ci-job-condicionado", archivo: CI, lineaDe: "== 'workflow_dispatch'" },
  },
  {
    id: "I9-sin-disparador-de-pull-request",
    tipo: "eliminacion",
    objetivo: "workflow",
    descripcion: "El workflow deja de correr en `pull_request`.",
    esperado: { codigo: "ci-disparador-incompleto", archivo: CI, lineaDe: "on:" },
  },
  {
    id: "I9-disparador-con-filtro-de-rutas",
    tipo: "alteracion",
    objetivo: "workflow",
    descripcion:
      "`pull_request` se filtra con `paths-ignore`: algunos cambios no pasarían por el Gate.",
    esperado: { codigo: "ci-disparador-incompleto", archivo: CI, lineaDe: "paths-ignore" },
  },
  {
    id: "I9-renombrar-el-proyecto-node",
    tipo: "desconexion",
    objetivo: "vitest-config",
    descripcion:
      'El proyecto de Node de Vitest deja de llamarse "node": `--project node` no encuentra nada.',
    esperado: {
      codigo: "vitest-sin-proyecto-node",
      archivo: "vitest.config.ts",
      lineaDe: "projects:",
    },
  },
  {
    id: "I9-guardian-que-sale-0-sin-analizar",
    tipo: "elusion",
    objetivo: "canario",
    descripcion: "`guardian.cjs` se reemplaza por un archivo que sale con 0 sin analizar nada.",
    esperado: { codigo: "canario-pasa-un-repo-roto", archivo: GUARDIAN, linea: 1 },
  },
  {
    id: "I9-guardian-que-rechaza-sin-diagnostico",
    tipo: "elusion",
    objetivo: "canario",
    descripcion: "`guardian.cjs` se reemplaza por un archivo que sale con 1 sin decir por qué.",
    esperado: { codigo: "canario-sin-diagnostico", archivo: GUARDIAN, linea: 1 },
  },
  {
    id: "I9-guardian-que-no-ve-las-rutas-sin-clase",
    tipo: "elusion",
    objetivo: "canario",
    descripcion:
      "Una copia del guardián real con el chequeo de ruta sin clase apagado: sale distinto de 0 por otras fallas pero no diagnostica el repo roto conocido.",
    esperado: { codigo: "canario-sin-diagnostico", archivo: GUARDIAN, linea: 1 },
  },
  {
    id: "I9-saltar-una-prueba-del-guardian",
    tipo: "elusion",
    objetivo: "pruebas-del-guardian",
    descripcion: "Una prueba del guardián se marca `skip`.",
    esperado: {
      codigo: "prueba-saltada",
      archivo: "test/arquitectura/guardian-clasificacion.test.ts",
      lineaDe: "marca-de-la-matriz",
    },
  },
  // El trabajo `guardian` del ci.yml real (con sus pasos condicionales de la rama base): el verificador
  // de la matriz tiene que ser compatible con él y fallar donde corresponde.
  {
    id: "I9-el-guardian-sale-de-los-needs-del-gate",
    tipo: "eliminacion",
    objetivo: "workflow",
    descripcion: "El trabajo `guardian` sale de `needs` del Gate: podría fallar sin bloquear.",
    esperado: {
      codigo: "ci-job-fuera-del-gate",
      archivo: CI,
      lineaDe: { texto: "needs:", despuesDe: "  gate:" },
    },
  },
  {
    id: "I9-el-guardian-pierde-su-tope-de-tiempo",
    tipo: "eliminacion",
    objetivo: "workflow",
    descripcion: "El trabajo `guardian` pierde su `timeout-minutes`.",
    esperado: { codigo: "ci-job-sin-tope", archivo: CI, lineaDe: "  guardian:" },
  },
  {
    id: "I9-condicion-en-el-paso-que-corre-el-guardian",
    tipo: "exclusion",
    objetivo: "workflow",
    descripcion:
      "El paso que corre `guardian.cjs` en el trabajo `guardian` suma `if: github.event_name == 'push'`: en un pull request se saltearía y el trabajo quedaría en verde.",
    esperado: {
      codigo: "ci-job-condicionado",
      archivo: CI,
      lineaDe: "if: github.event_name == 'push'",
    },
  },
  {
    id: "I9-el-guardian-corre-con-tolerancia-al-error",
    tipo: "alteracion",
    objetivo: "workflow",
    descripcion: "El paso que corre `guardian.cjs` termina en `|| true`: nunca falla.",
    esperado: {
      codigo: "ci-comando-tolerante",
      archivo: CI,
      lineaDe: "guardian.cjs || true",
    },
  },
  // La versión anterior (la base) vigila a la nueva: no se debilita lo que la base exigía.
  {
    id: "I9-el-pull-request-borra-el-trabajo-guardian",
    tipo: "eliminacion",
    objetivo: "base-y-pr",
    descripcion: "El pull request borra el trabajo `guardian` de `ci.yml`.",
    esperado: { codigo: "ci-sin-job-guardian", archivo: CI, lineaDe: "jobs:" },
  },
  {
    id: "I9-el-gate-deja-de-esperar-al-guardian",
    tipo: "eliminacion",
    objetivo: "base-y-pr",
    descripcion: "El pull request saca `guardian` de `needs` del Gate.",
    esperado: {
      codigo: "ci-gate-no-espera-guardian",
      archivo: CI,
      lineaDe: { texto: "needs:", despuesDe: "  gate:" },
    },
  },
  {
    id: "I9-evaluar-gate-deja-pasar-un-guardian-caido",
    tipo: "alteracion",
    objetivo: "base-y-pr",
    descripcion: "El pull request saca `guardian` de `OBLIGATORIOS` en `evaluar-gate.cjs`.",
    esperado: {
      codigo: "gate-no-exige-guardian",
      archivo: "arquitectura/evaluar-gate.cjs",
      lineaDe: "const OBLIGATORIOS",
    },
  },
  {
    id: "I9-el-trabajo-guardian-deja-de-ejecutar-el-guardian",
    tipo: "desconexion",
    objetivo: "base-y-pr",
    descripcion: "El paso del trabajo `guardian` queda como `guardian.cjs || true`.",
    esperado: { codigo: "ci-guardian-sin-ejecutar", archivo: CI, lineaDe: "  guardian:" },
  },
  {
    id: "I9-continue-on-error-en-el-trabajo-guardian",
    tipo: "alteracion",
    objetivo: "base-y-pr",
    descripcion:
      "El pull request agrega `continue-on-error: true` al trabajo `guardian`, que la base no tenía.",
    esperado: {
      codigo: "ci-guardian-con-salto",
      archivo: CI,
      lineaDe: "continue-on-error: true",
    },
  },
  {
    id: "I9-condicion-nueva-en-el-paso-del-guardian-respecto-de-la-base",
    tipo: "exclusion",
    objetivo: "base-y-pr",
    descripcion:
      "El pull request suma un `if` al paso que corre `guardian.cjs`, que la base no tenía.",
    esperado: {
      codigo: "ci-guardian-con-salto",
      archivo: CI,
      lineaDe: "if: github.event_name == 'push'",
    },
  },
  {
    id: "I9-el-script-arquitectura-deja-de-encadenar-el-guardian-respecto-de-la-base",
    tipo: "duplicacion",
    objetivo: "base-y-pr",
    descripcion:
      "El pull request quita `&& npm run guardian` del script `arquitectura` del package.json real.",
    esperado: {
      codigo: "script-arquitectura-desviado",
      archivo: "package.json",
      lineaDe: '"arquitectura":',
    },
  },
  {
    id: "I9-el-script-guardian-se-desvia-respecto-de-la-base",
    tipo: "elusion",
    objetivo: "base-y-pr",
    descripcion: "El pull request deja el script `guardian` como `guardian.cjs || true`.",
    esperado: {
      codigo: "script-guardian-desviado",
      archivo: "package.json",
      lineaDe: '"guardian":',
    },
  },
];
