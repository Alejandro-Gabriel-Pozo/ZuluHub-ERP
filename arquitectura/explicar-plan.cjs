/**
 * EXPLICABILIDAD del plan de mutación: por qué corre cada grupo y qué archivos del cambio arrastran más. Solo MIRA: no decide ni cambia nada de lo que el planificador (`planificar-mutacion.cjs`)
 * eligió; lo que explica es lo que el plan ya eligió.
 *
 * Previene: no saber por qué un PR de 24 archivos enciende 75 de 162 grupos (~474 min) y esperar más de una hora en cola sin poder decir qué archivo ni qué cadena de importaciones lo causa
 * (medido el 15/12/2026 sobre el PR #960: una línea en `fiscal/superficie/facturacion.ts` arrastraba 53 grupos). Cada grupo elegido sale con su razón REAL y, si no se puede explicar, con
 * «sin explicación»: nunca se inventa una cadena. Las razones son las mismas que usa el plan, en su orden:
 *   - `propio`: cambió un archivo que el grupo muta;
 *   - `camino`: archivo cambiado ← cadena de importaciones más corta ← prueba del filtro del grupo (la prueba cambia de resultado porque ejercita lo cambiado);
 *   - `global`: el cambio es de lo que vitest carga antes de toda prueba (`globalSetup`, `setupFiles`): alcanza a todas;
 *   - `lee-apps` / `lee-datos`: la prueba lee como texto un archivo de `apps/` o un dato declarado (`lecturas-de-apps.json`, `lecturas-de-datos.json`), un vínculo que el grafo no ve;
 *   - los enlaces del guardián (sus pruebas dependen de todo lo que leen; `conEnlacesDelGuardian`) se marcan en la cadena; el filtro del guardián se dice aparte.
 * Hoy NO cambia qué corre (modo observación: PR1 del arnés de selección). Chequeo: `test/arquitectura/explicar-plan.test.ts` (una violación inyectada por razón, y que el plan queda igual con y sin observar).
 */
const fs = require("node:fs");
const { informar } = require("./informe-de-seleccion.cjs");
const path = require("node:path");

/** Cuántas líneas de cada lista se muestran (el resto se cuenta). */
const MAXIMO_DE_ARCHIVOS_POR_ARCHIVO = 60;
const MAXIMO_DE_NODOS_POR_CAMBIO = 5;
const MAXIMO_DE_CAMBIOS_CON_NODOS = 8;
const SALTOS_DE_NODOS = 3;

/**
 * Recorrido hacia atrás (de lo importado a quien lo importa) desde TODOS los archivos cambiados a la vez: para cada archivo alcanzado, la cadena más corta hasta el cambio más cercano.
 * Orden fijo (las listas se ordenan) para que la misma entrada dé siempre la misma explicación.
 *
 * @param {Readonly<Record<string, readonly string[]>>} dependencias archivo → archivos que importa
 * @param {readonly string[]} cambiados
 * @returns {Map<string, string>} archivo → el archivo que importa y está un paso más cerca del cambio (los cambiados no están)
 */
function recorrerHaciaAtras(dependencias, cambiados) {
  const importadores = new Map();
  for (const archivo of Object.keys(dependencias)) {
    for (const importado of dependencias[archivo]) {
      if (!importadores.has(importado)) importadores.set(importado, []);
      importadores.get(importado).push(archivo);
    }
  }
  const padre = new Map();
  const vistos = new Set(cambiados);
  let frente = [...cambiados];
  while (frente.length > 0) {
    const siguiente = [];
    for (const actual of frente) {
      for (const importador of importadores.get(actual) ?? []) {
        if (vistos.has(importador)) continue;
        vistos.add(importador);
        padre.set(importador, actual);
        siguiente.push(importador);
      }
    }
    frente = siguiente;
  }
  return padre;
}

/** La cadena desde el cambio hasta `archivo`: `[cambio, …, archivo]`; `null` si el recorrido no lo alcanzó (y no es un cambiado). */
function cadenaHasta(archivo, padre, cambiados) {
  const cadena = [archivo];
  while (!cambiados.has(cadena[0])) {
    const anterior = padre.get(cadena[0]);
    if (anterior === undefined) return null;
    cadena.unshift(anterior);
  }
  return cadena;
}

/**
 * La razón por la que UNA prueba cambia de resultado, en el orden en que el plan la cuenta; `null` si no se puede explicar.
 *
 * @returns {{ tipo: "camino", cadena: string[] } | { tipo: "prueba-cambiada", archivo: string } | { tipo: "global", archivo: string } | { tipo: "lee-apps", archivo: string } | { tipo: "lee-datos", archivo: string } | null}
 */
function razonDeLaPrueba(prueba, ctx) {
  const cadena = cadenaHasta(prueba, ctx.padre, ctx.cambiados);
  if (cadena !== null && cadena.length === 1) return { tipo: "prueba-cambiada", archivo: prueba };
  if (cadena !== null) return { tipo: "camino", cadena };
  const global = ctx.raicesGlobales.find((raiz) => ctx.cambiados.has(raiz));
  if (global !== undefined) return { tipo: "global", archivo: global };
  const leido = (lecturas, archivos) => {
    const patrones = lecturas[prueba];
    if (patrones === undefined) return undefined;
    for (const patron of patrones) {
      const archivo = [...archivos].find((a) => path.posix.matchesGlob(a, patron));
      if (archivo !== undefined) return archivo;
    }
    return undefined;
  };
  const deApps = leido(ctx.lecturas, ctx.enApps);
  if (deApps !== undefined) return { tipo: "lee-apps", archivo: deApps };
  const deDatos = leido(ctx.lecturasDeDatos, ctx.enDatos);
  if (deDatos !== undefined) return { tipo: "lee-datos", archivo: deDatos };
  return null;
}

/** El tamaño de una razón, para quedarse con la más corta: un camino por su largo; lo demás, sin cadena. */
const largoDe = (razon) => (razon.tipo === "camino" ? razon.cadena.length : 1);

/**
 * La razón por la que el plan eligió un grupo (las mismas ramas de `decidirPorFiltro`). Devuelve `{ tipo: "sin-explicacion" }` si ninguna prueba del grupo se puede explicar.
 *
 * @param {{ grupo: string, pruebas?: string, expandidos: readonly string[] }} grupo
 */
function razonDelGrupo(grupo, ctx) {
  const propio = grupo.expandidos.map(ctx.archivoDe).find((archivo) => ctx.enElGrafo.has(archivo));
  if (propio !== undefined) return { tipo: "propio", archivo: propio };
  const { corridas, sinPrueba } = ctx.pruebasDelFiltro(grupo.pruebas, ctx.universo);
  // Sin filtro (nada que correr) o con una entrada que no resuelve ninguna prueba, el plan deja correr con todas: las que importan son las que ejercitan algún archivo del grupo.
  const conTodas = corridas.length === 0 || sinPrueba.length > 0;
  const archivosDelGrupo = new Set(grupo.expandidos.map(ctx.archivoDe));
  const candidatas = (conTodas ? [...ctx.afectadas.keys()] : corridas)
    .filter((prueba) => ctx.afectadas.has(prueba))
    .filter(
      (prueba) => !conTodas || [...archivosDelGrupo].some((a) => ctx.afectadas.get(prueba).has(a)),
    )
    .sort();
  let mejor = null;
  for (const prueba of candidatas) {
    const razon = razonDeLaPrueba(prueba, ctx);
    if (razon !== null && (mejor === null || largoDe(razon) < largoDe(mejor.razon))) {
      mejor = { prueba, razon };
    }
  }
  if (mejor === null) return { tipo: "sin-explicacion" };
  return { ...mejor.razon, prueba: mejor.prueba, conTodas };
}

/** Por qué un grupo del guardián entró al plan: el dato que leen sus pruebas o el cambio que toca el guardián (con la regla de `guardian-en-pr.cjs`, que pasa como `gruposDelPlan`). */
function motivoDelGuardian(grupo, ctx) {
  if (!ctx.esDelGuardian(grupo)) return null;
  if (ctx.guardianPorDatos) return "un dato que leen las pruebas del guardián";
  const cambio = ctx.cambiosDeCodigo.find((c) => ctx.gruposDelPlan([grupo], [c]).length > 0);
  return cambio === undefined ? null : `el PR toca el guardián (${cambio})`;
}

/**
 * Arma la explicación de un plan por grafo. `plan` es lo que devolvió `planificar`; `visto` lo que `planificar` entregó a `observar`.
 *
 * @param {{
 *   plan: { completo: boolean, motivo: string, grupos: readonly { grupo: string }[] },
 *   visto: { enElGrafo: ReadonlySet<string>, enApps: ReadonlySet<string>, enDatos: ReadonlySet<string>, afectadas: ReadonlyMap<string, ReadonlySet<string>>, guardianPorDatos: boolean, cambiosDeCodigo: readonly string[] } | undefined,
 *   grupos: readonly { grupo: string, pruebas?: string, minutos?: number, expandidos: readonly string[] }[],
 *   dependencias: Readonly<Record<string, readonly string[]>>,
 *   herramientas: {
 *     archivoDe: (entrada: string) => string,
 *     esPruebaDeNode: (archivo: string) => boolean,
 *     gruposDelPlan: (grupos: readonly object[], cambios: readonly string[]) => readonly object[],
 *     esDelGuardian: (grupo: { expandidos: readonly string[] }) => boolean,
 *     pruebasDelFiltro: (pruebas: string | undefined, universo: readonly string[]) => { corridas: string[], sinPrueba: string[] },
 *     raicesGlobales: readonly string[],
 *     lecturas: Readonly<Record<string, readonly string[]>>,
 *     lecturasDeDatos: Readonly<Record<string, readonly string[]>>,
 *     planificarSolo: (cambio: string) => { grupos: readonly { grupo: string }[] },
 *   },
 * }} entrada
 */
function explicarElPlan({ plan, visto, grupos, dependencias, herramientas: h }) {
  if (plan.completo) {
    return { modo: "todos", motivo: plan.motivo, grupos: [], porArchivo: [], nodos: [] };
  }
  if (plan.grupos.length === 0 || visto === undefined) {
    return { modo: "nada", motivo: plan.motivo, grupos: [], porArchivo: [], nodos: [] };
  }
  const cambiados = new Set([...visto.enElGrafo, ...visto.enApps, ...visto.enDatos]);
  const ctx = {
    ...visto,
    padre: recorrerHaciaAtras(dependencias, [...visto.enElGrafo]),
    cambiados: visto.enElGrafo,
    archivoDe: h.archivoDe,
    gruposDelPlan: h.gruposDelPlan,
    esDelGuardian: h.esDelGuardian,
    pruebasDelFiltro: h.pruebasDelFiltro,
    raicesGlobales: h.raicesGlobales,
    lecturas: h.lecturas,
    lecturasDeDatos: h.lecturasDeDatos,
    universo: Object.keys(dependencias).filter(h.esPruebaDeNode),
  };
  const porNombre = new Map(grupos.map((g) => [g.grupo, g]));
  const minutosDe = (nombre) => porNombre.get(nombre)?.minutos ?? 0;

  const explicados = [];
  for (const { grupo: nombre } of plan.grupos) {
    const definido = porNombre.get(nombre);
    const razon =
      definido === undefined ? { tipo: "sin-explicacion" } : razonDelGrupo(definido, ctx);
    const guardian = definido === undefined ? null : motivoDelGuardian(definido, ctx);
    explicados.push({ grupo: nombre, minutos: minutosDe(nombre), razon, guardian });
  }

  // Lo que arrastra cada archivo cambiado por sí solo: el plan que saldría si fuera el único cambio.
  const candidatosASolas = [...cambiados];
  const medidos = candidatosASolas.slice(0, MAXIMO_DE_ARCHIVOS_POR_ARCHIVO);
  const porArchivo = medidos
    .map((cambio) => {
      const solo = h.planificarSolo(cambio).grupos;
      return {
        cambio,
        grupos: solo.length,
        minutos: Math.round(solo.reduce((suma, g) => suma + minutosDe(g.grupo), 0) * 10) / 10,
      };
    })
    .sort(
      (a, b) => b.minutos - a.minutos || b.grupos - a.grupos || a.cambio.localeCompare(b.cambio),
    );

  // Los nodos a 1 a 3 saltos de cada cambio por los que pasan los grupos explicados con un camino.
  const cuenta = new Map();
  for (const { grupo, razon } of explicados) {
    if (razon.tipo !== "camino") continue;
    const [cambio, ...resto] = razon.cadena;
    for (const [indice, nodo] of resto.slice(0, SALTOS_DE_NODOS).entries()) {
      if (nodo === razon.prueba) continue;
      const clave = `${cambio}\u0000${nodo}`;
      const previo = cuenta.get(clave) ?? { cambio, nodo, saltos: indice + 1, grupos: new Set() };
      previo.grupos.add(grupo);
      cuenta.set(clave, previo);
    }
  }
  const nodos = [...cuenta.values()]
    .map(({ cambio, nodo, saltos, grupos: gs }) => ({ cambio, nodo, saltos, grupos: gs.size }))
    .sort((a, b) => b.grupos - a.grupos || a.saltos - b.saltos || a.nodo.localeCompare(b.nodo));
  const porCambio = new Map();
  for (const n of nodos) {
    const lista = porCambio.get(n.cambio) ?? [];
    if (lista.length < MAXIMO_DE_NODOS_POR_CAMBIO) lista.push(n);
    porCambio.set(n.cambio, lista);
  }
  // `nodos` ya viene ordenado por grupos: el Map conserva ese orden, así que el primer cambio es el que más arrastra.
  const cambiosConNodos = [...porCambio.entries()].slice(0, MAXIMO_DE_CAMBIOS_CON_NODOS);

  return {
    modo: "por-grafo",
    motivo: plan.motivo,
    grupos: explicados,
    porArchivo,
    sinMedir: candidatosASolas.length - medidos.length,
    nodos: cambiosConNodos.flatMap(([, lista]) => lista),
  };
}

/** Una cadena `cambio ← … ← prueba`; un salto que NO es una importación (un enlace que el guardián declara) lleva `⟵guardián`. */
function textoDeLaCadena(cadena, reales) {
  return cadena
    .map((nodo, i) => {
      if (i === 0) return nodo;
      const importador = nodo;
      const importado = cadena[i - 1];
      const real = reales[importador]?.includes(importado) === true;
      return `${real ? "←" : "⟵guardián"} ${importador}`;
    })
    .join(" ");
}

/** La razón de un grupo, en una línea. */
function textoDeLaRazon({ razon, guardian }, reales) {
  const cola = guardian === null ? "" : ` [en el plan por: ${guardian}]`;
  switch (razon.tipo) {
    case "propio":
      return `cambió un archivo suyo: ${razon.archivo}${cola}`;
    case "prueba-cambiada":
      return `cambió la prueba ${razon.archivo}, que es del grupo${cola}`;
    case "camino":
      return `${textoDeLaCadena(razon.cadena, reales)} (prueba del grupo${razon.conTodas ? ", el grupo corre con todas" : ""})${cola}`;
    case "global":
      return `${razon.archivo} lo carga vitest antes de toda prueba (globalSetup o setupFiles): alcanza a todas${cola}`;
    case "lee-apps":
      return `la prueba ${razon.prueba} lee como texto ${razon.archivo} (lecturas-de-apps.json)${cola}`;
    case "lee-datos":
      return `la prueba ${razon.prueba} lee el dato ${razon.archivo} (lecturas-de-datos.json)${cola}`;
    default:
      return `sin explicación${cola}`;
  }
}

/**
 * El texto para el log y el resumen del job (Markdown). Una sola fuente de las líneas: el log las usa tal cual y el resumen las pone en un bloque de código.
 *
 * @returns {{ texto: string, markdown: string }}
 */
function redactar(explicacion, reales) {
  if (explicacion.modo === "todos") {
    const linea = `Explicación: corren TODOS los grupos completos: ${explicacion.motivo}.`;
    return { texto: linea, markdown: linea };
  }
  if (explicacion.modo === "nada") {
    const linea = `Explicación: no corre ningún grupo: ${explicacion.motivo}.`;
    return { texto: linea, markdown: linea };
  }
  const lineas = [
    "Explicación (por qué corre cada grupo: archivo cambiado ← importaciones ← prueba):",
  ];
  for (const g of explicacion.grupos) {
    lineas.push(`- ${g.grupo} (${g.minutos} min): ${textoDeLaRazon(g, reales)}`);
  }
  lineas.push("Cuellos de botella (lo que arrastra cada archivo cambiado por sí solo):");
  for (const a of explicacion.porArchivo) {
    lineas.push(`- ${a.cambio}: ${a.grupos} grupo(s), ${a.minutos} min declarados`);
  }
  if (explicacion.sinMedir > 0) {
    lineas.push(`- (${explicacion.sinMedir} archivo(s) más sin medir por separado)`);
  }
  lineas.push(`Nodos a 1 a ${SALTOS_DE_NODOS} saltos del cambio por los que pasan más grupos:`);
  for (const n of explicacion.nodos) {
    lineas.push(`- ${n.cambio} → ${n.nodo} (${n.saltos} salto(s)): ${n.grupos} grupo(s)`);
  }
  if (explicacion.nodos.length === 0)
    lineas.push("- ninguno (ningún grupo se explica por una cadena de importaciones)");
  const texto = lineas.join("\n");
  const markdown = `### Mutación: por qué corre cada grupo\n\n\`\`\`text\n${texto}\n\`\`\``;
  return { texto, markdown };
}

/**
 * Explica el plan por grafo en el log y, si el job lo permite, en el resumen del paso (`GITHUB_STEP_SUMMARY`). Solo MIRA y NO decide nada: si la explicación falla, el plan ya se imprimió y se publicó, y el fallo se dice
 * (en el log, sin tragarlo) pero no hace fallar el job. `h` son las herramientas del planificador (se pasan, no se importan: un archivo no importa al otro).
 */
function explicarEnElJob({ plan, visto, entrada, modulos, h }) {
  const generar = (titulo, producir) => {
    try {
      return producir();
    } catch (error) {
      const linea = `${titulo} no disponible (no afecta al plan): ${error instanceof Error ? error.message : String(error)}`;
      return { texto: linea, markdown: linea };
    }
  };
  const explicacion = generar("Explicación", () =>
    redactar(
      explicarElPlan({
        plan,
        visto,
        grupos: entrada.grupos,
        dependencias: entrada.dependencias,
        herramientas: {
          archivoDe: h.archivoDe,
          esPruebaDeNode: h.esPruebaDeNode,
          gruposDelPlan: h.gruposDelPlan,
          esDelGuardian: h.esDelGuardian,
          pruebasDelFiltro: h.pruebasDelFiltro,
          raicesGlobales: h.raicesGlobales,
          lecturas: entrada.lecturas ?? h.lecturas,
          lecturasDeDatos: entrada.lecturasDeDatos ?? h.lecturasDeDatos,
          planificarSolo: (cambio) => h.planificar({ ...entrada, cambios: [cambio] }),
        },
      }),
      h.dependenciasDelGrafo(modulos),
    ),
  );
  const porSimbolo = generar("Selección por símbolo", () =>
    informar({ plan, entrada, modulos, leerTexto: h.leerTexto, leerBase: h.leerBase, h }),
  );
  process.stdout.write(`${explicacion.texto}\n${porSimbolo.texto}\n`);
  const resumen = process.env["GITHUB_STEP_SUMMARY"];
  if (resumen === undefined || resumen === "") return;
  try {
    fs.appendFileSync(resumen, `${explicacion.markdown}\n\n${porSimbolo.markdown}\n`);
  } catch (error) {
    process.stdout.write(`Resumen del paso no disponible (no afecta al plan): ${String(error)}\n`);
  }
}

module.exports = {
  explicarEnElJob,
  recorrerHaciaAtras,
  cadenaHasta,
  razonDeLaPrueba,
  razonDelGrupo,
  explicarElPlan,
  textoDeLaCadena,
  textoDeLaRazon,
  motivoDelGuardian,
  redactar,
};
