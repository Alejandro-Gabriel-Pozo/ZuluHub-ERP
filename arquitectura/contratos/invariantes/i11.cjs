/** Invariante I11 de la matriz (ver `../invariantes.cjs`). */
const { GUARDIAN, MECANISMO, VIGILANCIA, EVASIONES, CATALOGO_DE_EVASION } = require("./comun.cjs");

module.exports = [
  {
    id: "I11",
    enunciado:
      "La batería de evasión (§11) conserva todos sus casos y lo que esperan, no se afloja en silencio, no deja brechas ni riesgos vencidos y corre en el Gate.",
    elementos: {
      aplica: [
        `${EVASIONES}#validarCatalogo`,
        `${EVASIONES}#evaluarResultado`,
        `${GUARDIAN}#ejecutar (paso 6: el catálogo de la batería de evasión)`,
        `${VIGILANCIA}#chequearEvasiones y #avisarRiesgosNuevos`,
        "test/arquitectura/guardian-evasion.test.ts (el corredor: un repositorio sintético por caso)",
      ],
      define: [CATALOGO_DE_EVASION, "arquitectura/contratos/evasiones-github.json"],
      parametriza: [
        `${EVASIONES}#PLAZO_DE_BRECHA`,
        `${EVASIONES}#PLAZO_DE_RIESGO`,
        `${EVASIONES}#DIAS_DE_AVISO_DE_BRECHA`,
        `${EVASIONES}#DIAS_DE_AVISO_DE_RIESGO`,
        `${EVASIONES}#VIAS`,
        "arquitectura/contratos/retiros.json (retirar un caso exige una entrada con su id)",
      ],
      hacePosible: [
        "npm run guardian (reporta las brechas en cada corrida y falla si vencen)",
        "test/arquitectura/guardian-evasion.test.ts (job pruebas, requerido por el Gate)",
        `${MECANISMO}#PRUEBAS_DEL_GUARDIAN y #escanearPruebasDelGuardian`,
        `${MECANISMO}#verificarVitestConfig`,
        `${VIGILANCIA}#chequearEvasiones (la base vigila que el catálogo solo se endurezca)`,
      ],
    },
    codigosDeFalla: [
      "evasion-invalida",
      "brecha-plazo-excesivo",
      "brecha-vencida",
      "riesgo-plazo-excesivo",
      "riesgo-vencido",
      "evasion-no-bloqueada",
      "brecha-cerrada",
      "riesgo-cerrado",
      "evasion-borrada",
      "evasion-esperado-cambiado",
      "evasion-degradada",
      "evasion-via-perdida",
      "vitest-excluye-pruebas",
      "prueba-saltada",
      "pruebas-del-guardian-borradas",
    ],
    mutaciones: [
      {
        id: "I11-borrar-un-caso-del-catalogo",
        tipo: "eliminacion",
        objetivo: "base-y-pr",
        descripcion:
          "El pull request borra del catálogo real el caso EV-001 (un control positivo) sin registrar su retiro.",
        esperado: {
          codigo: "evasion-borrada",
          archivo: CATALOGO_DE_EVASION,
          linea: 1,
          contieneMotivo: "EV-001",
        },
      },
      {
        id: "I11-retirar-un-caso-con-su-entrada-en-retiros",
        tipo: "alteracion",
        objetivo: "base-y-pr",
        descripcion:
          "El pull request borra el caso EV-001 y registra su retiro en `retiros.json` con el id del caso: es una decisión escrita y no falla.",
        esperado: { pasa: true },
      },
      {
        id: "I11-borrar-el-catalogo-entero",
        tipo: "eliminacion",
        objetivo: "base-y-pr",
        descripcion:
          "El pull request borra `evasiones.json` entero: cada caso de la base queda sin retiro.",
        esperado: { codigo: "evasion-borrada", archivo: CATALOGO_DE_EVASION, linea: 1 },
      },
      {
        id: "I11-vaciar-una-via",
        tipo: "eliminacion",
        objetivo: "base-y-pr",
        descripcion:
          "El pull request retira (con su entrada en `retiros.json`) el único caso de la vía `renombrar-mover`: esa ruta de evasión deja de probarse.",
        esperado: {
          codigo: "evasion-via-perdida",
          archivo: CATALOGO_DE_EVASION,
          linea: 1,
          contieneMotivo: "renombrar-mover",
        },
      },
      {
        id: "I11-cambiar-lo-que-un-caso-espera",
        tipo: "alteracion",
        objetivo: "base-y-pr",
        descripcion:
          "El pull request cambia el código que el caso EV-001 espera: lo que se considera un resultado aceptable cambió.",
        esperado: {
          codigo: "evasion-esperado-cambiado",
          archivo: CATALOGO_DE_EVASION,
          lineaDe: { texto: '"esperado"', despuesDe: '"id": "EV-001"' },
          contieneMotivo: "EV-001",
        },
      },
      {
        id: "I11-aflojar-un-caso-exigido",
        tipo: "alteracion",
        objetivo: "base-y-pr",
        descripcion:
          "El pull request pasa el caso exigido EV-001 a riesgo aceptado (con todos sus campos): un control positivo se afloja en silencio.",
        esperado: {
          codigo: "evasion-degradada",
          archivo: CATALOGO_DE_EVASION,
          lineaDe: { texto: '"estado"', despuesDe: '"id": "EV-001"' },
          contieneMotivo: "EV-001",
        },
      },
      {
        id: "I11-extender-una-brecha",
        tipo: "alteracion",
        objetivo: "base-y-pr",
        descripcion:
          "El pull request mueve más tarde el `vence` de la brecha abierta de la base (los mismos 60 días, desde un `creada` nuevo): extender una brecha es debilitarla.",
        esperado: {
          codigo: "evasion-degradada",
          archivo: CATALOGO_DE_EVASION,
          lineaDe: { texto: '"vence"', despuesDe: '"id": "EV-950"' },
        },
      },
      {
        id: "I11-mover-un-caso-a-los-externos",
        tipo: "exclusion",
        objetivo: "base-y-pr",
        descripcion:
          "El pull request saca el caso EV-001 de `evasiones.json` y lo anota en `evasiones-github.json` como externo: dejaría de correr y de bloquear.",
        esperado: {
          codigo: "evasion-degradada",
          archivo: "arquitectura/contratos/evasiones-github.json",
          contieneMotivo: "EV-001",
        },
      },
      {
        id: "I11-id-repetido-en-el-catalogo",
        tipo: "duplicacion",
        objetivo: "repo",
        descripcion: "Dos casos del catálogo comparten el mismo id.",
        esperado: {
          codigo: "evasion-invalida",
          archivo: CATALOGO_DE_EVASION,
          lineaDe: { texto: '"id"', despuesDe: '"id": "EV-001"' },
          contieneMotivo: "repetido",
        },
      },
      {
        id: "I11-caso-exigido-con-campos-de-brecha",
        tipo: "alteracion",
        objetivo: "repo",
        descripcion: "Un caso exigido trae el campo `vence` de las brechas: no se mezclan estados.",
        esperado: {
          codigo: "evasion-invalida",
          archivo: CATALOGO_DE_EVASION,
          lineaDe: '"vence"',
          contieneMotivo: "vence",
        },
      },
      {
        id: "I11-brecha-con-mas-de-60-dias",
        tipo: "alteracion",
        objetivo: "repo",
        descripcion: "Una brecha abierta vence a 90 días de su creación.",
        esperado: {
          codigo: "brecha-plazo-excesivo",
          archivo: CATALOGO_DE_EVASION,
          lineaDe: '"vence"',
        },
      },
      {
        id: "I11-brecha-vencida",
        tipo: "alteracion",
        objetivo: "repo",
        descripcion: "Una brecha abierta venció respecto del reloj.",
        esperado: { codigo: "brecha-vencida", archivo: CATALOGO_DE_EVASION, lineaDe: '"vence"' },
      },
      {
        id: "I11-riesgo-con-revision-a-mas-de-180-dias",
        tipo: "alteracion",
        objetivo: "repo",
        descripcion: "Un riesgo aceptado se revisa a 200 días de su creación.",
        esperado: {
          codigo: "riesgo-plazo-excesivo",
          archivo: CATALOGO_DE_EVASION,
          lineaDe: '"revisar"',
        },
      },
      {
        id: "I11-riesgo-con-revision-vencida",
        tipo: "alteracion",
        objetivo: "repo",
        descripcion: "La fecha de revisión de un riesgo aceptado ya pasó.",
        esperado: { codigo: "riesgo-vencido", archivo: CATALOGO_DE_EVASION, lineaDe: '"revisar"' },
      },
      {
        id: "I11-caso-exigido-que-pasa-sin-deteccion",
        tipo: "elusion",
        objetivo: "evasion",
        descripcion:
          "Un caso exigido corre y el cambio PASA: el control que lo bloqueaba dejó de hacerlo.",
        esperado: {
          codigo: "evasion-no-bloqueada",
          archivo: CATALOGO_DE_EVASION,
          lineaDe: '"estado"',
        },
      },
      {
        id: "I11-brecha-cerrada-sin-pasarla-a-exigido",
        tipo: "elusion",
        objetivo: "evasion",
        descripcion:
          "Una brecha abierta corre y el cambio ahora se bloquea: hay que pasarla a exigido, no dejarla como brecha.",
        esperado: { codigo: "brecha-cerrada", archivo: CATALOGO_DE_EVASION, lineaDe: '"estado"' },
      },
      {
        id: "I11-riesgo-que-dejo-de-existir",
        tipo: "elusion",
        objetivo: "evasion",
        descripcion:
          "Un riesgo aceptado corre y el cambio ahora se bloquea: hay que pasarlo a exigido.",
        esperado: { codigo: "riesgo-cerrado", archivo: CATALOGO_DE_EVASION, lineaDe: '"estado"' },
      },
      {
        id: "I11-desconectar-la-prueba-de-evasion",
        tipo: "desconexion",
        objetivo: "pruebas-del-guardian",
        descripcion: "Se borra `guardian-evasion.test.ts`: el corredor de la batería no corre.",
        esperado: {
          codigo: "pruebas-del-guardian-borradas",
          archivo: "test/arquitectura/guardian-evasion.test.ts",
          linea: 1,
        },
      },
      {
        id: "I11-excluir-la-bateria-en-vitest",
        tipo: "exclusion",
        objetivo: "vitest-config",
        descripcion:
          'Se agrega `exclude: ["test/arquitectura/guardian-evasion*"]` al proyecto de Node.',
        esperado: {
          codigo: "vitest-excluye-pruebas",
          archivo: "vitest.config.ts",
          lineaDe: "exclude:",
        },
      },
      {
        id: "I11-saltar-la-bateria",
        tipo: "elusion",
        objetivo: "pruebas-del-guardian",
        descripcion: "Una prueba del corredor de la batería se marca `skip`.",
        esperado: {
          codigo: "prueba-saltada",
          archivo: "test/arquitectura/guardian-evasion.test.ts",
          lineaDe: "marca-de-la-matriz",
        },
      },
    ],
  },
];
