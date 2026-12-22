/** Invariante I7 de la matriz (ver `../invariantes.cjs`). */
const {
  GUARDIAN,
  CLASIFICACION,
  COMPARACION,
  MECANISMO,
  VIGILANCIA,
  PRUEBAS,
} = require("./comun.cjs");

module.exports = [
  {
    id: "I7",
    enunciado: "«Pasó» significa «se analizó algo».",
    elementos: {
      aplica: [
        `${GUARDIAN}#ejecutar (sin-rutas, clase-sin-rutas, detector-sin-rutas)`,
        `${COMPARACION}#comparar (ruta-ilegible)`,
        `${MECANISMO}#verificarInformeDeEvidencia`,
        `${VIGILANCIA}#chequearLectura (lo que no se pudo leer es una falla, no un «pasa»)`,
      ],
      define: ["arquitectura/contratos/informe.json (evidencia de cada corrida)"],
      parametriza: [`${CLASIFICACION}#CLASES_ESPERADAS`, "detector.clases"],
      hacePosible: [
        "`git ls-files -z` (cargarDelRepo: un nombre que no es UTF-8, un enlace roto o una ruta ausente que no es un borrado pendiente fallan)",
        "npm run guardian",
        `${PRUEBAS}`,
        "la batería de evasión (EV-084, EV-100, EV-101: lo que no se pudo leer nunca pasa en silencio)",
      ],
    },
    codigosDeFalla: [
      "sin-rutas",
      "clase-sin-rutas",
      "detector-sin-rutas",
      "ruta-ilegible",
      "informe-sin-evidencia",
      "arbol-ilegible",
      "base-ilegible",
    ],
    mutaciones: [
      {
        id: "I7-repositorio-sin-archivos",
        tipo: "eliminacion",
        objetivo: "repo",
        descripcion: "`git ls-files` no devuelve ninguna ruta.",
        esperado: { codigo: "sin-rutas", archivo: CLASIFICACION, linea: 2 },
      },
      {
        id: "I7-clase-esperada-vacia",
        tipo: "eliminacion",
        objetivo: "repo",
        descripcion: "Se borran todos los archivos de la clase `pruebas`.",
        esperado: {
          codigo: "clase-sin-rutas",
          archivo: CLASIFICACION,
          linea: 11,
          contieneMotivo: "«pruebas»",
        },
      },
      {
        id: "I7-archivo-ilegible",
        tipo: "alteracion",
        objetivo: "repo",
        descripcion: "Un archivo que un detector debe analizar no se puede leer.",
        esperado: { codigo: "ruta-ilegible", archivo: "apps/web/ui/Caja.module.css", linea: 1 },
      },
      {
        id: "I7-archivo-que-no-es-texto-utf8",
        tipo: "elusion",
        objetivo: "repo",
        descripcion:
          "Una hoja de estilos se guarda en UTF-16 (con bytes nulos): ningún detector la puede leer y no se omite por su extensión.",
        esperado: { codigo: "ruta-ilegible", archivo: "apps/web/ui/Linea.module.css", linea: 1 },
      },
      {
        id: "I7-detector-sobre-clase-sin-texto",
        tipo: "desconexion",
        objetivo: "repo",
        descripcion:
          "Un detector queda apuntando a la clase `pruebas` y esa clase solo tiene archivos binarios.",
        esperado: {
          codigo: "detector-sin-rutas",
          archivo: "arquitectura/contratos/contratos.cjs",
          linea: 4,
          contrato: "color-separador",
        },
      },
      {
        id: "I7-excluir-todos-los-archivos-del-detector",
        tipo: "exclusion",
        objetivo: "repo",
        descripcion:
          "Se excluyen a mano todos los archivos de la clase `frontend`: los detectores no analizarían ninguno.",
        esperado: {
          codigo: "detector-sin-rutas",
          archivo: "arquitectura/contratos/contratos.cjs",
          linea: 4,
          contrato: "color-separador",
        },
      },
      {
        id: "I7-informe-sin-reglas-ejecutadas",
        tipo: "elusion",
        objetivo: "informe",
        descripcion: "El informe de una corrida «que pasa» no lista las reglas que ejecutó.",
        esperado: {
          codigo: "informe-sin-evidencia",
          archivo: "arquitectura/contratos/informe.json",
          linea: 1,
        },
      },
      {
        id: "I7-el-registro-del-pr-no-se-puede-leer",
        tipo: "alteracion",
        objetivo: "base-y-pr",
        descripcion:
          "El `contratos.cjs` del pull request lanza un error al cargarse: la vigilancia no puede comparar y no lo da por bueno.",
        esperado: {
          codigo: "arbol-ilegible",
          archivo: "arquitectura/contratos/contratos.cjs",
          linea: 1,
        },
      },
      {
        id: "I7-el-registro-de-la-base-no-se-puede-leer",
        tipo: "desconexion",
        objetivo: "base-y-pr",
        descripcion:
          "El `contratos.cjs` de la base lanza un error al cargarse: no hay con qué comparar y no se da por bueno.",
        esperado: {
          codigo: "base-ilegible",
          archivo: "arquitectura/contratos/contratos.cjs",
          linea: 1,
        },
      },
      {
        id: "I7-duplicar-rutas",
        tipo: "duplicacion",
        noAplica:
          "El guardián deduplica las rutas (`new Set`): listar una ruta dos veces no cambia qué se analiza ni permite pasar con menos cobertura; no existe un camino de duplicación que haga pasar sin analizar.",
      },
    ],
  },
];
