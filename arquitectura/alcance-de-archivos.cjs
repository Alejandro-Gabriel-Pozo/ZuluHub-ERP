/**
 * Presupuesto de ALCANCE: qué porcentaje de las pruebas alcanza (por importaciones que existen al ejecutar) cada archivo de código de `src/`.
 *
 * Previene: el acoplamiento que hace que un cambio de una línea encienda decenas de grupos de mutación (medido el 15/12/2026 sobre el PR #960: `fiscal/superficie/facturacion.ts`, una línea,
 * alcanzaba 53 de 162 grupos, ~301 min declarados, porque `fiscal/publico.ts` y los catálogos agregados los importa casi todo). El planificador (`planificar-mutacion.cjs`) elige por ese grafo:
 * cuanto más lejos llega un archivo, más cuesta tocarlo. Un archivo que supera el umbral sin declararse, o uno declarado que crece, falla; lo declarado lleva su motivo, vence y solo baja.
 *
 * Qué cuenta: las aristas que quedan al ejecutar. Las de solo tipos (`import type` y `export type` puros) se borran al compilar y NO cuentan; las `import { type A }` en línea SÍ (con
 * `verbatimModuleSyntax` quedan como un `import` real, 186 aristas al 15/12/2026: ver `aristas-de-tipo.cjs`, el único clasificador). Denominador: las pruebas del proyecto `node` de vitest (`src/**` y `test/**`, las únicas que la mutación corre), las mismas del planificador.
 * Contarlas no cambia el resultado de hoy: los mismos 29 archivos pasan el umbral (medido el 15/12/2026 con y sin ellas).
 *
 * Sin disco propio: recibe el grafo crudo (`leerGrafoCrudo`), el presupuesto leído y cómo leer el texto de un archivo. Chequeo: `test/arquitectura/alcance-de-archivos.test.ts` (una violación inyectada por caso).
 */
const { aristasDeTipoPuro } = require("./aristas-de-tipo.cjs");

/** Porcentaje de pruebas desde el cual un archivo tiene que estar declarado. */
const UMBRAL_DE_ALCANCE = 50;
/** Un archivo declarado deja de estar «sobre el umbral» recién cuando cae esta cantidad de puntos por debajo (así agregar pruebas no lo hace oscilar y fallar un PR ajeno). */
const HISTERESIS = 5;
/** Puntos de aire con que se declara un máximo: `maximo = ceil(alcance) + HOLGURA_AL_DECLARAR` (el alcance baja o sube solo porque se agregan pruebas). */
const HOLGURA_AL_DECLARAR = 2;
/** Cuántos puntos por encima de su alcance real puede quedar un máximo antes de exigir bajarlo (el presupuesto solo baja). */
const HOLGURA_TOLERADA = 5;
/** Plazo máximo de la declaración, en días desde hoy. */
const DIAS_MAXIMOS_DE_VIGENCIA = 90;

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

const esObjeto = (valor) => valor !== null && typeof valor === "object" && !Array.isArray(valor);

/** `AAAA-MM-DD` + días (en UTC: no hay horas en juego). */
function sumarDias(fecha, dias) {
  const d = new Date(`${fecha}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/**
 * El mapa archivo → archivos que importa AL EJECUTAR: sin las aristas de tipo puro (`aristas-de-tipo.cjs`).
 *
 * @param {readonly { source: string, dependencies: readonly { resolved: string, module: string, dependencyTypes: readonly string[], dynamic?: boolean, couldNotResolve?: boolean, coreModule?: boolean }[] }[]} modulos
 * @param {(archivo: string) => string | null} leerTexto el texto de cada archivo (para distinguir `import type` de `import { type A }`)
 * @returns {Record<string, string[]>}
 */
function dependenciasEnEjecucion(modulos, leerTexto) {
  const borradas = aristasDeTipoPuro(modulos, leerTexto);
  const salida = {};
  for (const modulo of modulos) {
    const destinos = modulo.dependencies
      .filter((d) => !d.couldNotResolve && !d.coreModule)
      .map((d) => d.resolved)
      .filter((destino) => borradas.get(modulo.source)?.has(destino) !== true);
    salida[modulo.source] = [...new Set(destinos)];
  }
  return salida;
}

/**
 * Cuántas pruebas alcanza cada archivo (la prueba cuenta como alcanzando todo su cierre de importaciones, ella incluida).
 *
 * @param {Readonly<Record<string, readonly string[]>>} dependencias
 * @param {(archivo: string) => boolean} esPrueba las pruebas del universo (las que corre vitest)
 * @returns {{ total: number, cuantas: Map<string, number> }}
 */
function contarAlcance(dependencias, esPrueba) {
  const pruebas = Object.keys(dependencias).filter(esPrueba);
  const cuantas = new Map();
  for (const prueba of pruebas) {
    const visto = new Set([prueba]);
    const pendientes = [prueba];
    while (pendientes.length > 0) {
      const actual = pendientes.pop();
      for (const importado of dependencias[actual] ?? []) {
        if (!visto.has(importado)) {
          visto.add(importado);
          pendientes.push(importado);
        }
      }
    }
    for (const archivo of visto) cuantas.set(archivo, (cuantas.get(archivo) ?? 0) + 1);
  }
  return { total: pruebas.length, cuantas };
}

/**
 * Los problemas de la regla; vacío = cumple.
 *
 * @param {{
 *   alcance: ReadonlyMap<string, number>,   archivo de código de `src/` → pruebas que lo alcanzan (solo archivos de código; los que ninguna prueba alcanza pueden faltar)
 *   total: number,                          pruebas del universo
 *   existentes: ReadonlySet<string>,        todos los archivos de código de `src/` (para detectar una declaración de algo que ya no existe)
 *   presupuesto: { vence?: unknown, archivos?: unknown },
 *   hoy: string,                            AAAA-MM-DD en Argentina
 *   cantidadMaxima: number,                 la cantidad más alta de archivos declarados que se aceptó jamás (solo baja)
 * }} entrada
 * @returns {string[]}
 */
function evaluarElAlcance({ alcance, total, existentes, presupuesto, hoy, cantidadMaxima }) {
  const problemas = [];
  const { vence, archivos } = presupuesto;
  if (typeof vence !== "string" || !FECHA.test(vence)) {
    problemas.push("alcance-de-archivos.json: «vence» tiene que ser una fecha AAAA-MM-DD");
  } else if (vence < hoy) {
    problemas.push(
      `alcance-de-archivos.json: la declaración venció el ${vence}: revisá cada archivo (¿bajó?, ¿sigue su motivo?) y renová el plazo a propósito`,
    );
  } else if (vence > sumarDias(hoy, DIAS_MAXIMOS_DE_VIGENCIA)) {
    problemas.push(
      `alcance-de-archivos.json: «vence» (${vence}) pasa de ${DIAS_MAXIMOS_DE_VIGENCIA} días desde hoy (${hoy})`,
    );
  }
  if (!esObjeto(archivos)) {
    problemas.push(
      "alcance-de-archivos.json: «archivos» tiene que ser { <archivo>: { maximo, motivo } }",
    );
    return problemas;
  }
  const declarados = new Map();
  for (const [archivo, declaracion] of Object.entries(archivos)) {
    const maximo = esObjeto(declaracion) ? declaracion["maximo"] : undefined;
    const motivo = esObjeto(declaracion) ? declaracion["motivo"] : undefined;
    if (!Number.isInteger(maximo) || maximo < UMBRAL_DE_ALCANCE || maximo > 100) {
      problemas.push(
        `alcance-de-archivos.json: «${archivo}» tiene que llevar «maximo» entero entre ${UMBRAL_DE_ALCANCE} y 100`,
      );
    } else if (typeof motivo !== "string" || motivo.trim() === "") {
      problemas.push(`alcance-de-archivos.json: «${archivo}» tiene que llevar su «motivo»`);
    } else declarados.set(archivo, maximo);
  }
  const porcentaje = (archivo) => ((alcance.get(archivo) ?? 0) * 100) / total;
  for (const archivo of [...alcance.keys()].sort()) {
    const pct = porcentaje(archivo);
    if (!declarados.has(archivo)) {
      if (pct >= UMBRAL_DE_ALCANCE) {
        problemas.push(
          `${archivo}: lo alcanza el ${pct.toFixed(1)} % de las pruebas (umbral ${UMBRAL_DE_ALCANCE} %) y no está declarado: sacale la dependencia que lo acerca a todo, o declaralo con su motivo en arquitectura/deuda/alcance-de-archivos.json`,
        );
      }
    } else if (pct > declarados.get(archivo)) {
      problemas.push(
        `${archivo}: su alcance creció a ${pct.toFixed(1)} % (máximo declarado ${declarados.get(archivo)} %); quitá lo que lo hizo crecer`,
      );
    }
  }
  for (const archivo of [...declarados.keys()].sort()) {
    const maximo = declarados.get(archivo);
    if (!existentes.has(archivo)) {
      problemas.push(
        `${archivo}: ya no existe; sacalo de arquitectura/deuda/alcance-de-archivos.json`,
      );
      continue;
    }
    const pct = porcentaje(archivo);
    if (pct < UMBRAL_DE_ALCANCE - HISTERESIS) {
      problemas.push(
        `${archivo}: bajó a ${pct.toFixed(1)} %, por debajo del umbral: sacalo de arquitectura/deuda/alcance-de-archivos.json`,
      );
    } else if (maximo > Math.ceil(pct) + HOLGURA_TOLERADA) {
      problemas.push(
        `${archivo}: su alcance bajó a ${pct.toFixed(1)} %: bajá el máximo (hoy ${maximo} %) a ${Math.ceil(pct) + HOLGURA_AL_DECLARAR}`,
      );
    }
  }
  if (declarados.size > cantidadMaxima) {
    problemas.push(
      `alcance-de-archivos.json: ${declarados.size} archivos declarados, más que los ${cantidadMaxima} que se aceptaron; solo baja`,
    );
  }
  return problemas;
}

module.exports = {
  UMBRAL_DE_ALCANCE,
  HISTERESIS,
  HOLGURA_AL_DECLARAR,
  HOLGURA_TOLERADA,
  DIAS_MAXIMOS_DE_VIGENCIA,
  sumarDias,
  dependenciasEnEjecucion,
  contarAlcance,
  evaluarElAlcance,
};
