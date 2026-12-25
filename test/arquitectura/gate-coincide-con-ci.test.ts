import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { describe, expect, it } from "vitest";

/** La imagen de Postgres del CI: el espejo de Google fijado por digest (el digest de `postgres:18` que ya fijan los workflows de respaldo; ver la nota en `ci.yml`). */
const IMAGEN_DE_POSTGRES =
  "mirror.gcr.io/library/postgres@sha256:64c8b0d31e4ab6ea665e8426ea406a94bf52de3c05b3a4a8bf713704eefa9328";

/**
 * El job `Gate` es el chequeo requerido de `main` y decide su veredicto a partir de dos listas de
 * `arquitectura/evaluar-gate.cjs`. Esta prueba cierra el hueco entre esas listas y `ci.yml`:
 *
 *  - un job nuevo en `ci.yml` que nadie clasificó (el Gate lo ignoraría y un job rojo no bloquearía);
 *  - un job que sale de `needs` del Gate, o que desaparece o cambia de nombre;
 *  - un job con `continue-on-error`, o con un `if:` que lo saltea;
 *  - un job sin `timeout-minutes` (cuelga el CI hasta el tope de 6 horas de GitHub);
 *  - un Gate que ya no corre con `if: always()` (un job caído lo saltearía) o que ya no evalúa nada.
 *
 * LÍMITE: no hay un lector de YAML entre las dependencias directas (`yaml` está instalado solo como
 * dependencia transitiva y no se debe importar sin declararlo). `leerJobs` es un análisis de TEXTO que
 * entiende el estilo que Prettier impone a `ci.yml`: jobs a 2 espacios, propiedades de job a 4, `needs`
 * en lista de flujo `[a, b]` o de bloque, `if` y `timeout-minutes` escalares en una línea. Lo que no
 * entiende lo rechaza con un error (no lo ignora). No ve YAML con anclas o alias, ni `fromJSON` que
 * construya jobs, ni comandos que traguen el error (`|| true` dentro de un `run`): de eso se ocupa la
 * revisión humana de `ci.yml` (responsable en `.github/CODEOWNERS`) y `zizmor` (job `flujos`).
 */

const require = createRequire(import.meta.url);
const gate = require("../../arquitectura/evaluar-gate.cjs") as {
  evaluarGate: (
    needs: Record<string, { result: string; outputs?: Record<string, string> }>,
  ) => string[];
  OBLIGATORIOS: readonly string[];
  SOLO_EN_PULL_REQUEST: readonly string[];
  SALIDAS_DEL_PLAN: readonly string[];
};

const CI = readFileSync(join(import.meta.dirname, "../../.github/workflows/ci.yml"), "utf8");

/** Cómo se clasifica cada job de `ci.yml` para el Gate. */
interface Clasificacion {
  obligatorios: readonly string[];
  soloEnPullRequest: readonly string[];
  /** Jobs de mutación (matriz) que `evaluarGate` evalúa con una regla propia, no con las listas. */
  tratadosAparte: readonly string[];
  /** El propio job del Gate. */
  gate: string;
}

const CLASIFICACION: Clasificacion = {
  obligatorios: gate.OBLIGATORIOS,
  soloEnPullRequest: gate.SOLO_EN_PULL_REQUEST,
  // `mutacion` es la matriz por grupos: puede quedar `skipped` solo si el plan dijo `hay == false`
  // (regla de `mutacionAceptable` en evaluar-gate.cjs; se verifica abajo con `evaluarGate`).
  // `estabilidad` (copias repetidas de la integración) puede quedar `skipped` en un pull request si el plan
  // dijo `estabilidad == "false"` (regla de `estabilidadAceptable`) y en push a main (`SALTABLES_EN_PUSH`; `EVENTO` se verifica abajo).
  tratadosAparte: ["mutacion", "estabilidad"],
  gate: "gate",
};

const todosLosClasificados = (c: Clasificacion): string[] => [
  ...c.obligatorios,
  ...c.soloEnPullRequest,
  ...c.tratadosAparte,
  c.gate,
];

/**
 * La compilación de la web, los componentes y el recorrido (CI liviano, dueño 25/11/2026): en un pull request hacia la rama de integración se saltean si el plan dice que el cambio no toca la web
 * (`toca_web == 'false'`); en push, la nocturna y a pedido corren siempre, y si el plan cae o no dice nada (salida vacía) CORREN. El Gate acepta el salto solo así (`evaluar-gate.cjs`).
 */
const SI_DE_LA_WEB = {
  si: "${{ !cancelled() && github.event.pull_request.draft != true && (github.event_name == 'push' || needs.mutacion-plan.outputs.toca_web != 'false') }}",
  motivo:
    "se saltea solo si el plan terminó bien y dijo toca_web == 'false' en un pull request hacia la rama de integración (CI liviano); ante un plan caído o una salida vacía corre",
};

/**
 * Los únicos `if:` de job que hoy existen, cada uno con su motivo. Un job que no figura acá no puede
 * tener `if`: un `if` en un job obligatorio es una forma de saltearlo sin que nadie lo note.
 */
const SI_DE_JOB_ESPERADO: Readonly<Record<string, { si: string; motivo: string }>> = {
  pruebas: {
    si: "github.event.pull_request.draft != true",
    motivo:
      "un borrador no corre lo pesado (dueño, 01/12/2026); el Gate FALLA mientras el pull request sea borrador (`BORRADOR`), así que un salto por borrador nunca cuenta como verde",
  },
  dependencias: {
    si: "github.event_name == 'pull_request'",
    motivo:
      "revisa lo que un pull request agrega; en push a main queda skipped (SOLO_EN_PULL_REQUEST)",
  },
  "mutacion-plan": {
    si: "github.event_name != 'push'",
    motivo:
      "en push a main no corre (corre solo lo rápido; el Gate acepta el plan, la mutación y Estabilidad saltados solo en push: SALTABLES_EN_PUSH); en la nocturna, a pedido y en un pull request corre siempre",
  },
  estabilidad: {
    si: "github.event.pull_request.draft != true && github.event_name != 'push' && (github.event_name != 'pull_request' || needs.mutacion-plan.outputs.estabilidad == 'true')",
    motivo:
      "corre siempre en la nocturna y a pedido, nunca en push a main (corrió en su pull request); en un pull request, solo si el plan dice que el cambio puede afectar a la integración (el Gate acepta el salto solo así)",
  },
  mutacion: {
    si: "github.event.pull_request.draft != true && needs.mutacion-plan.outputs.hay == 'true'",
    motivo:
      "sin grupos que correr no hay matriz; el Gate lo acepta skipped solo si el plan terminó bien",
  },
  web: SI_DE_LA_WEB,
  componentes: SI_DE_LA_WEB,
  recorrido: SI_DE_LA_WEB,
  gate: {
    si: "always()",
    motivo:
      "tiene que correr aunque otro job caiga, si no un job rojo lo saltearía y quedaría «skipped»",
  },
};

/** Los `if:` de paso (dentro de `steps`) que hoy existen, por job. Un paso con `if` puede saltearse. */
const SI_DE_PASOS_ESPERADOS: Readonly<Record<string, readonly string[]>> = {
  // El guardián extrae la rama base y corre la vigilancia de la versión anterior SOLO en pull requests:
  // en push a main y en la corrida nocturna no hay base contra la que comparar.
  guardian: [
    "github.event_name == 'pull_request'", // checkout de la rama base
    "github.event_name == 'pull_request'", // no-debilitar.cjs de la base contra el árbol del PR
  ],
  componentes: [
    "steps.navegador.outputs.cache-hit != 'true'", // instalar el navegador si no estaba en el caché
    "steps.navegador.outputs.cache-hit == 'true'", // instalar solo las dependencias del sistema si estaba
  ],
};

/**
 * Jobs sin `timeout-minutes` que se conocen y se aceptan por ahora, con el motivo. Hoy ninguno (el hallazgo
 * del `gate` sin tope se cerró con `timeout-minutes: 5`). Si se agrega uno, cuando el job reciba su tope esta
 * prueba falla hasta que se saque la excepción, para que la lista no quede vieja.
 */
const SIN_TOPE_CONOCIDO: Readonly<Record<string, string>> = {};

interface JobDeCI {
  id: string;
  nombre: string | undefined;
  needs: string[];
  si: string | undefined;
  timeout: string | undefined;
  continueOnError: boolean;
  siDePasos: string[];
  texto: string;
}

const sinComentario = (valor: string): string => valor.replace(/\s+#.*$/, "").trim();
const sinComillas = (valor: string): string =>
  /^(["'])[^"']*\1$/.test(valor) ? valor.slice(1, -1) : valor;
const escalar = (valor: string): string => sinComillas(sinComentario(valor));

/** Lee los jobs de un `ci.yml`. Lanza un error si el texto no tiene la forma que entiende. */
function leerJobs(texto: string): Map<string, JobDeCI> {
  const lineas = texto
    .replaceAll("\r", "")
    .split("\n")
    .filter((l) => !l.trimStart().startsWith("#"));
  const inicio = lineas.findIndex((l) => /^jobs:\s*$/.test(l));
  if (inicio < 0) throw new Error("no hay una sección `jobs:`");

  const bloques = new Map<string, string[]>();
  let actual: string[] | undefined;
  for (const linea of lineas.slice(inicio + 1)) {
    if (linea.trim() === "") {
      actual?.push(linea);
      continue;
    }
    if (/^\S/.test(linea)) break; // otra sección de primer nivel: terminan los jobs
    const cabecera = /^ {2}([A-Za-z0-9_-]+):\s*$/.exec(linea);
    if (cabecera?.[1] !== undefined) {
      if (bloques.has(cabecera[1])) throw new Error(`el job «${cabecera[1]}» está duplicado`);
      actual = [];
      bloques.set(cabecera[1], actual);
    } else if (/^ {1,3}\S/.test(linea)) {
      throw new Error(`línea inesperada en el nivel de los jobs: «${linea.trim()}»`);
    } else if (actual === undefined) {
      throw new Error(`contenido antes del primer job: «${linea.trim()}»`);
    } else {
      actual.push(linea);
    }
  }
  if (bloques.size === 0) throw new Error("la sección `jobs:` no tiene ningún job");

  const jobs = new Map<string, JobDeCI>();
  for (const [id, cuerpo] of bloques) jobs.set(id, leerJob(id, cuerpo));
  return jobs;
}

function leerJob(id: string, cuerpo: readonly string[]): JobDeCI {
  const propiedad = (nombre: string): string | undefined => {
    const hallada = cuerpo
      .map((l) => new RegExp(`^ {4}${nombre}:[ \\t]*(.*)$`).exec(l)?.[1])
      .find((v) => v !== undefined);
    return hallada === undefined ? undefined : escalar(hallada);
  };
  return {
    id,
    nombre: propiedad("name"),
    needs: leerNeeds(cuerpo),
    si: propiedad("if"),
    timeout: propiedad("timeout-minutes"),
    // Cualquier mención, en el job o en un paso o en la estrategia: todas dejan pasar un fallo.
    continueOnError: cuerpo.some((l) => l.includes("continue-on-error")),
    siDePasos: cuerpo
      .map((l) => /^ {5,}(?:-\s+)?if:\s*(.*)$/.exec(l)?.[1])
      .filter((v): v is string => v !== undefined)
      .map(escalar),
    texto: cuerpo.join("\n"),
  };
}

function leerNeeds(cuerpo: readonly string[]): string[] {
  const donde = cuerpo.findIndex((l) => /^ {4}needs:/.test(l));
  if (donde < 0) return [];
  let desde = donde;
  let valor = sinComentario((cuerpo[donde] ?? "").replace(/^ {4}needs:/, ""));
  // Prettier deja la lista de flujo en la línea siguiente cuando no entra: `needs:` y abajo `[`.
  if (valor === "" && sinComentario(cuerpo[donde + 1] ?? "").startsWith("[")) {
    desde = donde + 1;
    valor = sinComentario(cuerpo[desde] ?? "");
  }
  if (valor.startsWith("[")) {
    // Lista de flujo, posiblemente en varias líneas: hasta el «]».
    let texto = valor;
    for (let i = desde + 1; !texto.includes("]") && i < cuerpo.length; i++) {
      texto += ` ${sinComentario(cuerpo[i] ?? "")}`;
    }
    if (!texto.includes("]")) throw new Error("la lista `needs` no cierra");
    return texto
      .slice(1, texto.indexOf("]"))
      .split(",")
      .map((n) => sinComillas(n.trim()))
      .filter((n) => n !== "");
  }
  if (valor !== "") return [sinComillas(valor)];
  const items: string[] = [];
  for (const linea of cuerpo.slice(donde + 1)) {
    const item = /^ {5,}-\s+(.+)$/.exec(linea)?.[1];
    if (item === undefined) break;
    items.push(escalar(item));
  }
  return items;
}

/**
 * El valor de `NEEDS` del paso del Gate con cada expresión reemplazada por lo que devuelva `valor`. `null` si no es el bloque plegado (`NEEDS: >-`) que se espera.
 */
function armarNeeds(texto: string, valor: (expresion: string) => string): string | null {
  const lineas = texto.split("\n");
  const inicio = lineas.findIndex((l) => /^ {10}NEEDS: >-$/.test(l));
  if (inicio < 0) return null;
  const cuerpo: string[] = [];
  for (const linea of lineas.slice(inicio + 1)) {
    if (!/^ {12}/.test(linea)) break;
    cuerpo.push(linea.slice(12));
  }
  return cuerpo.join("\n").replace(/\$\{\{\s*(.*?)\s*\}\}/g, (_, e: string) => valor(e));
}

/**
 * `NEEDS` tiene que traer EXACTAMENTE el resultado de cada job del `needs` del Gate y las salidas del plan de `SALIDAS_DEL_PLAN`, cada campo desde su propia expresión. Previene dos fallos: un job o un dato
 * que el Gate deja de ver (o que llega desde otro job), y que el dato vuelva a crecer con las salidas del plan hasta no entrar en una variable de entorno.
 */
function verificarNeeds(elGate: JobDeCI): string[] {
  const armado = armarNeeds(elGate.texto, (e) => JSON.stringify(e));
  if (armado === null) return ["no es el bloque `NEEDS: >-` campo por campo"];
  let recibido: unknown;
  try {
    recibido = JSON.parse(armado);
  } catch {
    return ["no es JSON válido"];
  }
  const esperado = Object.fromEntries(
    elGate.needs.map((job) => [
      job,
      {
        result: `toJSON(needs.${job}.result)`,
        ...(job === "mutacion-plan"
          ? {
              outputs: Object.fromEntries(
                gate.SALIDAS_DEL_PLAN.map((s) => [s, `toJSON(needs.mutacion-plan.outputs.${s})`]),
              ),
            }
          : {}),
      },
    ]),
  );
  return isDeepStrictEqual(recibido, esperado)
    ? []
    : ["no coincide con el `needs` del Gate y las salidas del plan que lee"];
}

/** Todo lo que está mal en `ci.yml` respecto del Gate: una línea por problema, con el job y el motivo. */
function verificarCI(texto: string, clasificacion: Clasificacion = CLASIFICACION): string[] {
  let jobs: Map<string, JobDeCI>;
  try {
    jobs = leerJobs(texto);
  } catch (error) {
    return [`ci.yml: no se pudo leer (${error instanceof Error ? error.message : String(error)})`];
  }
  const problemas: string[] = [];
  const clasificados = new Set(todosLosClasificados(clasificacion));

  // (a) El conjunto de jobs es exactamente el clasificado.
  for (const id of jobs.keys()) {
    if (!clasificados.has(id)) {
      problemas.push(
        `«${id}»: job de ci.yml sin clasificar; agregalo a OBLIGATORIOS o SOLO_EN_PULL_REQUEST en arquitectura/evaluar-gate.cjs (o a los tratados aparte de esta prueba): el Gate lo ignora`,
      );
    }
  }
  for (const id of clasificados) {
    if (!jobs.has(id))
      problemas.push(`«${id}»: está clasificado para el Gate pero no existe en ci.yml`);
  }

  // (b) El Gate espera a todos los demás.
  const elGate = jobs.get(clasificacion.gate);
  if (elGate !== undefined) {
    for (const id of clasificados) {
      if (id !== clasificacion.gate && !elGate.needs.includes(id)) {
        problemas.push(
          `«${id}»: falta en \`needs\` del job ${clasificacion.gate}; el Gate no lo espera`,
        );
      }
    }
    // (d) El Gate es el chequeo requerido, corre siempre y evalúa de verdad.
    if (elGate.nombre !== "Gate") {
      problemas.push(
        `«${elGate.id}»: su \`name\` es «${elGate.nombre ?? "(ninguno)"}» y debe ser «Gate»: es el nombre del chequeo requerido de main`,
      );
    }
    if (!elGate.texto.includes("run: node arquitectura/evaluar-gate.cjs")) {
      problemas.push(`«${elGate.id}»: ya no ejecuta \`node arquitectura/evaluar-gate.cjs\``);
    }
    if (!elGate.texto.includes("EVENTO: ${{ github.event_name }}")) {
      problemas.push(
        `«${elGate.id}»: ya no le pasa \`EVENTO: \${{ github.event_name }}\` a evaluar-gate (sin él, Estabilidad saltada nunca es válida)`,
      );
    }
    // El Gate FALLA en un borrador: sin `BORRADOR` un borrador con lo pesado saltado podría contar como verde (dueño, 01/12/2026).
    if (!elGate.texto.includes("BORRADOR: ${{ github.event.pull_request.draft }}")) {
      problemas.push(
        "el Gate no recibe `BORRADOR: ${{ github.event.pull_request.draft }}`: un borrador podría quedar verde sin haber corrido lo pesado",
      );
    }
    problemas.push(...verificarNeeds(elGate).map((p) => `«${elGate.id}»: NEEDS ${p}`));
  }

  // (e2) Borradores (dueño, 01/12/2026): al marcarlo «listo para revisión» tiene que disparar lo pesado, y al volverlo borrador, cancelarlo.
  if (
    !texto.includes("types: [opened, synchronize, reopened, ready_for_review, converted_to_draft]")
  ) {
    problemas.push(
      "el evento `pull_request` ya no incluye `ready_for_review` y `converted_to_draft`: al marcar el borrador «listo» no correría lo pesado",
    );
  }

  // (f) La política de concurrencia: los pull requests y los push a main se cancelan entre sí; la nocturna no.
  const concurrencia = leerConcurrencia(texto);
  if (concurrencia.grupo !== GRUPO_ESPERADO) {
    problemas.push(
      `concurrencia: el \`group\` es ${concurrencia.grupo === undefined ? "(ninguno)" : `«${concurrencia.grupo}»`} y debe ser «${GRUPO_ESPERADO}» (push a main, nocturna y cada pull request en grupos propios)`,
    );
  }
  if (concurrencia.cancelar !== CANCELAR_ESPERADO) {
    problemas.push(
      `concurrencia: \`cancel-in-progress\` es ${concurrencia.cancelar === undefined ? "(ninguno)" : `«${concurrencia.cancelar}»`} y debe ser «${CANCELAR_ESPERADO}» (cancelan los pull requests y los push a main; la nocturna nunca)`,
    );
  }

  // (h) `pruebas` en cuatro fragmentos (ver `PRUEBAS_EN_FRAGMENTOS`).
  problemas.push(...problemasDeLosFragmentos(texto, "ci.yml"));
  // (h3) Los locks del Postgres de las pruebas (ver `PIEZAS_DE_LOS_LOCKS`).
  problemas.push(...problemasDeLosLocks(texto, "ci.yml", ["pruebas", "estabilidad"]));
  // (h2) `recorrido` en tres fragmentos (ver `RECORRIDO_EN_FRAGMENTOS`).
  problemas.push(
    ...problemasDeLosFragmentos(texto, "ci.yml", "recorrido", RECORRIDO_EN_FRAGMENTOS),
  );

  // (g) Las copias de Estabilidad por evento: 3 en un pull request, 12 en la nocturna y a pedido.
  const matriz = leerMatrizDeEstabilidad(texto);
  if (matriz !== MATRIZ_DE_ESTABILIDAD_ESPERADA) {
    problemas.push(
      `estabilidad: la matriz de copias es ${matriz === undefined ? "(ninguna)" : `«${matriz}»`} y debe ser «${MATRIZ_DE_ESTABILIDAD_ESPERADA}» (3 copias en un pull request, 12 en la nocturna y a pedido)`,
    );
  }

  // (g2) Cada copia de Estabilidad en dos fragmentos (ver `ESTABILIDAD_EN_FRAGMENTOS`).
  problemas.push(...problemasDeLaEstabilidadEnFragmentos(texto));

  // (c) y (e) Por cada job clasificado que existe: sin fallos tragados, sin saltos, con tope.
  for (const id of clasificados) {
    const job = jobs.get(id);
    if (job === undefined) continue;
    if (job.continueOnError) {
      problemas.push(`«${id}»: tiene \`continue-on-error\`; un fallo suyo no frenaría el Gate`);
    }
    const permitido = SI_DE_JOB_ESPERADO[id];
    if (permitido === undefined && job.si !== undefined) {
      problemas.push(
        `«${id}»: tiene \`if: ${job.si}\` y no debería (un job así se puede saltear); si es legítimo, justificalo en SI_DE_JOB_ESPERADO`,
      );
    }
    if (permitido !== undefined && job.si !== permitido.si) {
      problemas.push(
        `«${id}»: su \`if\` es ${job.si === undefined ? "(ninguno)" : `«${job.si}»`} y debe ser «${permitido.si}» (${permitido.motivo})`,
      );
    }
    if (
      permitido === SI_DE_LA_WEB &&
      JSON.stringify(job.needs) !== JSON.stringify(["mutacion-plan"])
    ) {
      problemas.push(
        `«${id}»: tiene que esperar al plan (needs: mutacion-plan) para leer \`toca_web\`; hoy espera a [${job.needs.join(", ")}]`,
      );
    }
    const pasosPermitidos = [...(SI_DE_PASOS_ESPERADOS[id] ?? [])].sort();
    if (JSON.stringify([...job.siDePasos].sort()) !== JSON.stringify(pasosPermitidos)) {
      problemas.push(
        `«${id}»: los \`if\` de sus pasos son [${job.siDePasos.join(" | ")}] y deben ser [${pasosPermitidos.join(" | ")}]; un paso con \`if\` se puede saltear`,
      );
    }
    const tope = job.timeout !== undefined && /^[1-9]\d*$/.test(job.timeout);
    const excepcion = SIN_TOPE_CONOCIDO[id];
    if (!tope && excepcion === undefined) {
      problemas.push(
        `«${id}»: \`timeout-minutes\` ${job.timeout === undefined ? "falta" : `vale «${job.timeout}»`}; tiene que ser un entero mayor que 0`,
      );
    }
    if (tope && excepcion !== undefined) {
      problemas.push(
        `«${id}»: ya tiene \`timeout-minutes\`; sacalo de SIN_TOPE_CONOCIDO en esta prueba (${excepcion})`,
      );
    }
  }
  return problemas;
}

// ---------------------------------------------------------------------------------------------
// Política de concurrencia
// ---------------------------------------------------------------------------------------------

const GRUPO_ESPERADO =
  "ci-${{ github.event_name }}-${{ github.event_name == 'schedule' && github.sha || github.ref }}";
const CANCELAR_ESPERADO = "${{ github.event_name != 'schedule' }}";

/**
 * Cuántas copias de la integración repite `estabilidad` por evento (decisión del dueño, 16/11/2026: 3 en un pull request, 12 en la nocturna y a pedido; reemplaza
 * las 12 fijas del 2026-11-07). Previene: pagar 12 máquinas (~188 min) en cada pull request que toca la base cuando 3 alcanzan para verlo antes de mergear y la
 * nocturna sigue repitiendo 12 (el ahorro medido: ~140 min de máquina por pull request que la dispara). `push` no figura: el job no corre en push a main.
 */
const COPIAS_DE_ESTABILIDAD: Readonly<Record<string, number>> = {
  pull_request: 3,
  schedule: 12,
  workflow_dispatch: 12,
};
/**
 * `pruebas` corre en CUATRO fragmentos de la suite (`vitest --shard`; tres desde la decisión del dueño del 17/11/2026, opción B; cuatro desde el 27/11/2026, cuando partir `recorrido` dejó a `pruebas` como camino crítico: 10,6 min de mediana con tres). Previene: el timeout de un job monolítico al borde del límite
 * (run 43989591478: 20 min 16 s y 20 min 5 s cancelados) y que un fragmento se pierda sin que nadie lo note: la matriz es EXACTAMENTE [1, 2, 3], el total sale de `strategy.job-total`
 * (nunca un número escrito a mano que se desfase de la matriz), el fragmento llega por `PEDERNAL_FRAGMENTO` (lo lee `vitest.config.ts`; el paso sigue siendo `npm test`, que es lo que el guardián de contratos exige) y `fail-fast: false` deja correr y ver a todos. El resultado del job que ve el Gate (`needs.pruebas.result`) es
 * el agregado de la matriz: success solo si TODOS los fragmentos dieron success; cualquiera fallido o cancelado lo deja en failure o cancelled (fail-closed).
 */
const PRUEBAS_EN_FRAGMENTOS = {
  matriz: "[1, 2, 3, 4]",
  comando: "- run: npm test",
  entorno: ["PEDERNAL_FRAGMENTO: ${{ matrix.shard }}/${{ strategy.job-total }}"],
  topePorFragmento: 30,
} as const;

/** Lo que fija cada job que corre en fragmentos de `vitest --shard`. */
interface FragmentosEsperados {
  matriz: string;
  comando: string;
  entorno: readonly string[];
  topePorFragmento: number;
}

/**
 * `recorrido` corre en TRES fragmentos de los recorridos (la app real con Chromium y Postgres; 26/11/2026). Previene: el timeout de un job serial al borde del límite (mediana 13,7 min, máximo 15,0; dos
 * cancelaciones seguidas en c03db61a con 40 de 42 archivos en verde). Por fragmento ~6-7 min (reparto real medido: 252, 228 y 249 s de pruebas). El tope pasó de 15 a 25 el 22/12/2026: fragmentos en verde de hasta 14:38 y cortes a los 15 sin falla de prueba (`pruebas`: hasta 19:54, de 20 a 30).
 */
const RECORRIDO_EN_FRAGMENTOS: FragmentosEsperados = {
  matriz: "[1, 2, 3]",
  comando: "- run: npm run test:recorrido",
  entorno: ["PEDERNAL_FRAGMENTO: ${{ matrix.shard }}/${{ strategy.job-total }}"],
  topePorFragmento: 25,
};

/** Las líneas de `strategy` de un job en fragmentos y su comando de pruebas, o un motivo si no cumple. */
function problemasDeLosFragmentos(
  texto: string,
  archivo: string,
  job = "pruebas",
  fijado: FragmentosEsperados = PRUEBAS_EN_FRAGMENTOS,
): string[] {
  const cuerpo = leerJobs(texto).get(job)?.texto ?? "";
  const problemas: string[] = [];
  const esperado = (condicion: boolean, motivo: string) => {
    if (!condicion) problemas.push(`${archivo}: ${job}: ${motivo}`);
  };
  const lineas = cuerpo.split("\n").map((l) => l.replace(/\s+#.*$/, "").trimEnd());
  esperado(
    lineas.includes(`        shard: ${fijado.matriz}`),
    `la matriz de fragmentos tiene que ser \`shard: ${fijado.matriz}\` (${fijado.matriz.split(",").length} fragmentos, ninguno de menos)`,
  );
  esperado(
    lineas.includes("      fail-fast: false"),
    "falta `fail-fast: false` (un fragmento caído no puede cancelar a los otros)",
  );
  esperado(
    lineas.some((l) => l.trim() === fijado.comando),
    `el comando de pruebas tiene que ser \`${fijado.comando.slice(2)}\` (cada fragmento corre solo el suyo y el total sale de la matriz)`,
  );
  for (const variable of fijado.entorno) {
    esperado(
      lineas.some((l) => l.trim() === variable),
      `falta \`${variable}\` en el paso de las pruebas`,
    );
  }
  esperado(
    !/PEDERNAL_FRAGMENTO:[^\n]*\/\d+\s*$/m.test(cuerpo.replace(/#[^\n]*/g, "")),
    "falta `PEDERNAL_FRAGMENTO` con el total de la matriz: el total escrito a mano se desfasa de la matriz",
  );
  esperado(
    lineas.includes(`    timeout-minutes: ${fijado.topePorFragmento}`),
    `el tope por fragmento tiene que ser ${fijado.topePorFragmento} min (el decidido para este job)`,
  );
  esperado(
    lineas.some((l) => l.trim() === `image: ${IMAGEN_DE_POSTGRES}`),
    "cada fragmento tiene su propio Postgres 18 (service container del job)",
  );
  return problemas;
}

/**
 * El Postgres de las pruebas de integración sube `max_locks_per_transaction` a 256 (el valor por defecto, 64, agotó la tabla de locks compartida: `53200 out of shared memory`, #648, 27/11/2026,
 * cuando la prueba de 500 cobros contra el cierre coincidió en el mismo servidor con otras). Solo se aplica al arrancar: el paso reinicia el contenedor del servicio y comprueba el valor.
 * Con solo `max_locks_per_transaction` el 53200 siguió (#651): las transacciones SERIALIZABLE usan otra tabla, la de locks de predicado (`max_pred_locks_per_transaction`, 512).
 * Falla si un job que corre las pruebas de integración (`pruebas`, `estabilidad`) pierde alguna de esas cuatro piezas: el ajuste, el reinicio, la espera o la comprobación.
 */
const PIEZAS_DE_LOS_LOCKS: readonly (readonly [string, string])[] = [
  ["ALTER SYSTEM SET max_locks_per_transaction = 256", "el ajuste a 256"],
  [
    "ALTER SYSTEM SET max_pred_locks_per_transaction = 512",
    "el ajuste de los locks de predicado a 512 (transacciones SERIALIZABLE)",
  ],
  [
    `docker restart $(docker ps --filter "ancestor=${IMAGEN_DE_POSTGRES}" --format "{{.ID}}")`,
    "el reinicio del contenedor",
  ],
  ['pg_isready -d "$PRUEBAS_DATABASE_URL"', "la espera a que vuelva a aceptar conexiones"],
  [
    'SHOW max_locks_per_transaction")" = "256"',
    "la comprobación del valor (sin ella el job correría con la tabla chica sin saberlo)",
  ],
  ['SHOW max_pred_locks_per_transaction")" = "512"', "la comprobación de los locks de predicado"],
];

function problemasDeLosLocks(texto: string, archivo: string, jobs: readonly string[]): string[] {
  const problemas: string[] = [];
  for (const job of jobs) {
    const cuerpo = leerJobs(texto).get(job)?.texto ?? "";
    for (const [pieza, que] of PIEZAS_DE_LOS_LOCKS) {
      if (!cuerpo.includes(pieza))
        problemas.push(`${archivo}: ${job}: falta ${que} (max_locks_per_transaction)`);
    }
  }
  return problemas;
}

/**
 * `estabilidad` parte CADA copia de la integración en DOS fragmentos (`vitest --shard` por `PEDERNAL_FRAGMENTO`, cada uno con su propio Postgres; dueño, 06/12/2026, acortar el CI sin cambiar qué se prueba). Previene: una copia en un solo job
 * tardaba 20 a 37 min según la máquina (medido en 4 nocturnas y 8 pull requests, 03 al 06/12/2026) y era lo más lento de un pull request; y que partirla pierda pruebas sin que nadie lo note: la matriz es EXACTAMENTE `["1/2", "2/2"]`
 * (el total viaja junto al índice: `strategy.job-total` contaría también las copias), el comando sigue siendo `npx vitest run test/integracion` y el índice llega por `PEDERNAL_FRAGMENTO` desde la matriz. Con los dos fragmentos corren exactamente
 * los mismos archivos que la copia entera, cada uno una vez (`test/arquitectura/estabilidad-en-fragmentos.test.ts` lo comprueba con el repartidor real de Vitest).
 */
const ESTABILIDAD_EN_FRAGMENTOS = {
  matriz: '["1/2", "2/2"]',
  comando: "- run: npx vitest run test/integracion",
  entorno: "PEDERNAL_FRAGMENTO: ${{ matrix.fragmento }}",
} as const;

/** Lo que el job `estabilidad` tiene que traer para correr su copia en fragmentos (ver `ESTABILIDAD_EN_FRAGMENTOS`). */
function problemasDeLaEstabilidadEnFragmentos(texto: string): string[] {
  const cuerpo = leerJobs(texto).get("estabilidad")?.texto ?? "";
  const lineas = cuerpo.split("\n").map((l) => l.replace(/\s+#.*$/, "").trimEnd());
  const problemas: string[] = [];
  const esperado = (condicion: boolean, motivo: string) => {
    if (!condicion) problemas.push(`estabilidad: ${motivo}`);
  };
  esperado(
    lineas.includes(`        fragmento: ${ESTABILIDAD_EN_FRAGMENTOS.matriz}`),
    `la matriz de fragmentos tiene que ser \`fragmento: ${ESTABILIDAD_EN_FRAGMENTOS.matriz}\` (cada copia en dos fragmentos, ninguno de menos)`,
  );
  esperado(
    lineas.some((l) => l.trim() === ESTABILIDAD_EN_FRAGMENTOS.comando),
    `el comando de pruebas tiene que ser \`${ESTABILIDAD_EN_FRAGMENTOS.comando.slice(2)}\` (cada fragmento corre solo los archivos que le tocan)`,
  );
  esperado(
    lineas.some((l) => l.trim() === ESTABILIDAD_EN_FRAGMENTOS.entorno),
    `falta \`${ESTABILIDAD_EN_FRAGMENTOS.entorno}\` en el paso de las pruebas (sin él cada fragmento correría la copia entera)`,
  );
  esperado(
    lineas.includes("      fail-fast: false"),
    "falta `fail-fast: false` (un fragmento caído no puede cancelar a los otros)",
  );
  return problemas;
}

const MATRIZ_DE_ESTABILIDAD_ESPERADA =
  "${{ fromJSON(github.event_name == 'pull_request' && '[1, 2, 3]' || '[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]') }}";

/** La expresión de `matrix.corrida` del job `estabilidad`, tal como está escrita (sin comentarios). */
function leerMatrizDeEstabilidad(texto: string): string | undefined {
  const cuerpo = leerJobs(texto).get("estabilidad")?.texto ?? "";
  const linea = cuerpo.split("\n").find((l) => /^ {8}corrida:/.test(l));
  return linea === undefined ? undefined : escalar(linea.replace(/^ {8}corrida:[ \t]*/, ""));
}

/** El bloque `concurrency:` de primer nivel (`group` y `cancel-in-progress`), sin comentarios. */
function leerConcurrencia(texto: string): {
  grupo: string | undefined;
  cancelar: string | undefined;
} {
  const lineas = texto.replaceAll("\r", "").split("\n");
  const inicio = lineas.findIndex((l) => /^concurrency:\s*$/.test(l));
  if (inicio < 0) return { grupo: undefined, cancelar: undefined };
  const bloque: string[] = [];
  for (const l of lineas.slice(inicio + 1)) {
    if (/^\S/.test(l)) break;
    if (!l.trimStart().startsWith("#")) bloque.push(l);
  }
  const campo = (nombre: string): string | undefined => {
    const valor = bloque
      .map((l) => new RegExp(`^ {2}${nombre}:[ \\t]*(.*)$`).exec(l)?.[1])
      .find((v) => v !== undefined);
    return valor === undefined ? undefined : escalar(valor);
  };
  return { grupo: campo("group"), cancelar: campo("cancel-in-progress") };
}

/**
 * Qué grupo y qué cancelación resultan para un evento. Evalúa a mano las dos expresiones del `ci.yml` (lo que
 * calcularía GitHub): si alguien las cambia, `leerConcurrencia` ya no coincide con lo esperado y esto no se usa.
 */
function decisionDeConcurrencia(e: { evento: string; ref: string; sha: string }): {
  grupo: string;
  cancelar: boolean;
} {
  return {
    grupo: `ci-${e.evento}-${e.evento === "schedule" ? e.sha : e.ref}`,
    cancelar: e.evento !== "schedule",
  };
}

// ---------------------------------------------------------------------------------------------
// Alteraciones en memoria del `ci.yml` real (independientes del lector: operan sobre el texto).
// ---------------------------------------------------------------------------------------------

/** Reemplaza `de` por `a`, y falla si `de` no aparece exactamente una vez (la alteración no puede ser un no-op). */
function reemplazarUnico(texto: string, de: string | RegExp, a: string): string {
  const veces =
    typeof de === "string"
      ? texto.split(de).length - 1
      : (texto.match(new RegExp(de.source, `${de.flags}g`)) ?? []).length;
  if (veces !== 1)
    throw new Error(`el caso esperaba hallar «${String(de)}» una vez y hay ${veces}`);
  return texto.replace(de, () => a);
}

/** Como `reemplazarUnico`, para un texto que se toma al pie de la letra: ningún paso lo interpreta como patrón (CodeQL: los puntos de un nombre de servidor no son comodines). */
function reemplazarLiteralUnico(texto: string, de: string, a: string): string {
  const inicio = texto.indexOf(de);
  if (inicio < 0 || texto.indexOf(de, inicio + 1) >= 0)
    throw new Error(`el caso esperaba hallar «${de}» exactamente una vez`);
  return texto.slice(0, inicio) + a + texto.slice(inicio + de.length);
}

/** Aplica `cambio` solo al bloque del job `id` (desde su cabecera hasta la del job que sigue). */
function enJob(texto: string, id: string, cambio: (bloque: string) => string): string {
  const cabecera = `\n  ${id}:\n`;
  const inicio = texto.indexOf(cabecera);
  if (inicio < 0) throw new Error(`el caso no encuentra el job «${id}»`);
  const desde = inicio + cabecera.length;
  const siguiente = texto.slice(desde).search(/\n {2}[A-Za-z0-9_-]+:\n/);
  const fin = siguiente < 0 ? texto.length : desde + siguiente + 1;
  return texto.slice(0, inicio + 1) + cambio(texto.slice(inicio + 1, fin)) + texto.slice(fin);
}

/** Inserta una línea de propiedad de job justo debajo de su cabecera. */
const conPropiedad = (texto: string, id: string, linea: string): string =>
  enJob(texto, id, (b) => b.replace(/^.*\n/, (cabecera) => `${cabecera}    ${linea}\n`));

const sinJob = (texto: string, id: string): string => enJob(texto, id, () => "");

const sinEnNeeds = (texto: string, id: string): string =>
  enJob(texto, "gate", (b) => reemplazarUnico(b, `        ${id},\n`, ""));

const sinTimeout = (texto: string, id: string): string =>
  enJob(texto, id, (b) => reemplazarUnico(b, /^ {4}timeout-minutes: .*\n/m, ""));

const JOB_NUEVO =
  "\n  intruso:\n    runs-on: ubuntu-latest\n    timeout-minutes: 5\n    steps:\n      - run: exit 1\n\n  gate:\n";

interface Caso {
  nombre: string;
  alterar: (texto: string) => string;
  /** Fragmento que tiene que aparecer en algún problema: el job y el motivo, no solo «algo falló». */
  esperado: readonly string[];
  clasificacion?: Clasificacion;
}

const TODOS = todosLosClasificados(CLASIFICACION);
const SIN_GATE = TODOS.filter((id) => id !== CLASIFICACION.gate);
const CON_TOPE = TODOS.filter((id) => !(id in SIN_TOPE_CONOCIDO));

const CASOS: Caso[] = [
  {
    nombre: "agregar un job nuevo sin clasificar",
    alterar: (t) => reemplazarUnico(t, "\n  gate:\n", JOB_NUEVO),
    esperado: ["«intruso»", "sin clasificar"],
  },
  {
    nombre: "agregar un job nuevo sin clasificar, aunque el Gate lo espere en needs",
    alterar: (t) =>
      enJob(reemplazarUnico(t, "\n  gate:\n", JOB_NUEVO), "gate", (b) =>
        reemplazarUnico(b, "        estatico,\n", "        estatico,\n        intruso,\n"),
      ),
    esperado: ["«intruso»", "sin clasificar"],
  },
  {
    nombre: "clasificar en las listas un job que no existe en ci.yml",
    alterar: (t) => t,
    clasificacion: { ...CLASIFICACION, obligatorios: [...CLASIFICACION.obligatorios, "fantasma"] },
    esperado: ["«fantasma»", "no existe en ci.yml"],
  },
  {
    nombre: "sacar de las listas un job que sigue existiendo en ci.yml",
    alterar: (t) => t,
    clasificacion: { ...CLASIFICACION, obligatorios: CLASIFICACION.obligatorios.slice(1) },
    esperado: [`«${CLASIFICACION.obligatorios[0] ?? ""}»`, "sin clasificar"],
  },
  ...SIN_GATE.map((id): Caso => ({
    nombre: `quitar «${id}» de needs del gate`,
    alterar: (t) => sinEnNeeds(t, id),
    esperado: [`«${id}»`, "falta en `needs`"],
  })),
  ...TODOS.map((id): Caso => ({
    nombre: `agregar continue-on-error: true al job «${id}»`,
    alterar: (t) => conPropiedad(t, id, "continue-on-error: true"),
    esperado: [`«${id}»`, "continue-on-error"],
  })),
  {
    nombre: "continue-on-error en un paso del job «pruebas»",
    alterar: (t) =>
      enJob(t, "pruebas", (b) =>
        reemplazarUnico(
          b,
          "      - run: npm test",
          "      - run: npm test\n        continue-on-error: true",
        ),
      ),
    esperado: ["«pruebas»", "continue-on-error"],
  },
  {
    nombre: "continue-on-error atado a la matriz del job «mutacion»",
    alterar: (t) => conPropiedad(t, "mutacion", "continue-on-error: ${{ matrix.grupo != 'x' }}"),
    esperado: ["«mutacion»", "continue-on-error"],
  },
  ...CLASIFICACION.obligatorios.map((id): Caso => ({
    nombre: `agregar if: false al job obligatorio «${id}»`,
    alterar: (t) => conPropiedad(t, id, "if: false"),
    // `mutacion-plan` y los de la web ya tienen un `if` permitido: un segundo `if` lo cambia y se dice «debe ser».
    esperado: [
      `«${id}»`,
      id === "mutacion-plan" || id === "pruebas" || ["web", "componentes", "recorrido"].includes(id)
        ? "debe ser"
        : "if: false",
    ],
  })),
  ...["web", "componentes", "recorrido"].map((id): Caso => ({
    nombre: `CI liviano: «${id}» que se saltea ante un plan caído o una salida vacía (== 'true' en vez de != 'false')`,
    alterar: (t) =>
      enJob(t, id, (b) =>
        reemplazarUnico(b, "outputs.toca_web != 'false'", "outputs.toca_web == 'true'"),
      ),
    esperado: [`«${id}»`, "debe ser"],
  })),
  {
    nombre: "CI liviano: «recorrido» sin esperar al plan",
    alterar: (t) =>
      enJob(t, "recorrido", (b) => reemplazarUnico(b, "    needs: mutacion-plan\n", "")),
    esperado: ["«recorrido»"],
  },
  {
    nombre:
      "borradores: el Gate deja de recibir BORRADOR (un borrador con lo pesado saltado podría quedar verde)",
    alterar: (t) =>
      reemplazarUnico(t, "          BORRADOR: ${{ github.event.pull_request.draft }}\n", ""),
    esperado: ["Gate", "BORRADOR"],
  },
  {
    nombre: "borradores: «pruebas» corre también en un borrador (pierde su if)",
    alterar: (t) =>
      enJob(t, "pruebas", (b) =>
        reemplazarUnico(b, "    if: github.event.pull_request.draft != true\n", ""),
      ),
    esperado: ["«pruebas»", "debe ser"],
  },
  {
    nombre:
      "borradores: el evento pull_request pierde ready_for_review (marcar «listo» no dispararía lo pesado)",
    alterar: (t) =>
      reemplazarUnico(t, "reopened, ready_for_review, converted_to_draft]", "reopened]"),
    esperado: ["ready_for_review"],
  },
  {
    nombre: "agregar un if que saltea al job «mutacion-plan» con la forma del de dependencias",
    alterar: (t) => conPropiedad(t, "mutacion-plan", "if: github.event_name == 'pull_request'"),
    esperado: ["«mutacion-plan»", "debe ser"],
  },
  {
    nombre: "dejar «dependencias» siempre saltado (if: false)",
    alterar: (t) =>
      enJob(t, "dependencias", (b) =>
        reemplazarUnico(b, "if: github.event_name == 'pull_request'", "if: false"),
      ),
    esperado: ["«dependencias»", "debe ser"],
  },
  {
    nombre:
      "dejar «estabilidad» sin su if (correría siempre, aun cuando el plan dice que no hace falta)",
    alterar: (t) => enJob(t, "estabilidad", (b) => reemplazarUnico(b, /^ {4}if: .*\n/m, "")),
    esperado: ["«estabilidad»", "debe ser"],
  },
  {
    nombre:
      "«estabilidad» vuelve a ser solo de pull request (en main y en la nocturna no correría)",
    alterar: (t) =>
      enJob(t, "estabilidad", (b) =>
        reemplazarUnico(b, /^ {4}if: .*\n/m, "    if: github.event_name == 'pull_request'\n"),
      ),
    esperado: ["«estabilidad»", "debe ser"],
  },
  {
    nombre:
      "«estabilidad» no corre en la nocturna ni a pedido (el if pierde la rama de «no es pull request»)",
    alterar: (t) =>
      enJob(t, "estabilidad", (b) =>
        reemplazarUnico(b, "github.event_name != 'pull_request' || ", ""),
      ),
    esperado: ["«estabilidad»", "debe ser"],
  },
  {
    nombre: "«estabilidad» vuelve a correr en push a main (el if pierde la exclusión de push)",
    alterar: (t) =>
      enJob(t, "estabilidad", (b) =>
        reemplazarUnico(
          b,
          /^ {4}if: .*\n/m,
          "    if: github.event_name != 'pull_request' || needs.mutacion-plan.outputs.estabilidad == 'true'\n",
        ),
      ),
    esperado: ["«estabilidad»", "debe ser"],
  },
  {
    nombre: "«mutacion-plan» vuelve a correr en push a main (pierde su if)",
    alterar: (t) => enJob(t, "mutacion-plan", (b) => reemplazarUnico(b, /^ {4}if: .*\n/m, "")),
    esperado: ["«mutacion-plan»", "debe ser"],
  },
  {
    nombre:
      "«mutacion-plan» solo en pull request (la nocturna y a pedido se quedarían sin mutación)",
    alterar: (t) =>
      enJob(t, "mutacion-plan", (b) =>
        reemplazarUnico(b, /^ {4}if: .*\n/m, "    if: github.event_name == 'pull_request'\n"),
      ),
    esperado: ["«mutacion-plan»", "debe ser"],
  },
  {
    nombre: "«pruebas» pierde un fragmento (la matriz queda en [1, 2, 3])",
    alterar: (t) =>
      enJob(t, "pruebas", (b) => reemplazarUnico(b, "shard: [1, 2, 3, 4]", "shard: [1, 2, 3]")),
    esperado: ["pruebas", "la matriz de fragmentos"],
  },
  {
    nombre: "«pruebas» suma un fragmento sin decidirlo (la matriz queda en [1, 2, 3, 4, 5])",
    alterar: (t) =>
      enJob(t, "pruebas", (b) =>
        reemplazarUnico(b, "shard: [1, 2, 3, 4]", "shard: [1, 2, 3, 4, 5]"),
      ),
    esperado: ["pruebas", "la matriz de fragmentos"],
  },
  {
    nombre: "«pruebas» pierde `fail-fast: false` (un fragmento caído cancelaría a los otros)",
    alterar: (t) => enJob(t, "pruebas", (b) => reemplazarUnico(b, "      fail-fast: false\n", "")),
    esperado: ["pruebas", "fail-fast"],
  },
  {
    nombre: "«pruebas» deja de correr `npm test` (el guardián de contratos lo exige)",
    alterar: (t) =>
      enJob(t, "pruebas", (b) =>
        reemplazarUnico(b, "- run: npm test\n", "- run: npm run otra-cosa\n"),
      ),
    esperado: ["pruebas", "el comando de pruebas"],
  },
  {
    nombre:
      "«pruebas» escribe el total de fragmentos a mano (PEDERNAL_FRAGMENTO: ${{ matrix.shard }}/3)",
    alterar: (t) =>
      enJob(t, "pruebas", (b) =>
        reemplazarUnico(
          b,
          "${{ matrix.shard }}/${{ strategy.job-total }}",
          "${{ matrix.shard }}/3",
        ),
      ),
    esperado: ["pruebas", "falta `PEDERNAL_FRAGMENTO"],
  },
  {
    nombre: "«pruebas» pierde la variable del fragmento (cada job correría la suite entera)",
    alterar: (t) =>
      enJob(t, "pruebas", (b) =>
        reemplazarUnico(
          b,
          "          PEDERNAL_FRAGMENTO: ${{ matrix.shard }}/${{ strategy.job-total }}\n",
          "",
        ),
      ),
    esperado: ["pruebas", "falta `PEDERNAL_FRAGMENTO"],
  },
  {
    nombre: "«pruebas» sube el tope por fragmento a 35 (ya no es el decidido)",
    alterar: (t) =>
      enJob(t, "pruebas", (b) => reemplazarUnico(b, "timeout-minutes: 30", "timeout-minutes: 35")),
    esperado: ["pruebas", "el tope por fragmento"],
  },
  {
    nombre: "«recorrido» pierde un fragmento (la matriz queda en [1, 2])",
    alterar: (t) =>
      enJob(t, "recorrido", (b) => reemplazarUnico(b, "shard: [1, 2, 3]", "shard: [1, 2]")),
    esperado: ["recorrido", "la matriz de fragmentos"],
  },
  {
    nombre: "«recorrido» pierde `fail-fast: false` (un fragmento caído cancelaría a los otros)",
    alterar: (t) =>
      enJob(t, "recorrido", (b) => reemplazarUnico(b, "      fail-fast: false\n", "")),
    esperado: ["recorrido", "fail-fast"],
  },
  {
    nombre: "«recorrido» pierde la variable del fragmento (cada job correría todos los recorridos)",
    alterar: (t) =>
      enJob(t, "recorrido", (b) =>
        reemplazarUnico(
          b,
          "          PEDERNAL_FRAGMENTO: ${{ matrix.shard }}/${{ strategy.job-total }}\n",
          "",
        ),
      ),
    esperado: ["recorrido", "falta `PEDERNAL_FRAGMENTO"],
  },
  {
    nombre: "«recorrido» escribe el total de fragmentos a mano (${{ matrix.shard }}/3)",
    alterar: (t) =>
      enJob(t, "recorrido", (b) =>
        reemplazarUnico(
          b,
          "${{ matrix.shard }}/${{ strategy.job-total }}",
          "${{ matrix.shard }}/3",
        ),
      ),
    esperado: ["recorrido", "falta `PEDERNAL_FRAGMENTO"],
  },
  {
    nombre: "«recorrido» vuelve al tope de 15 min (ya no es el decidido por fragmento)",
    alterar: (t) =>
      enJob(t, "recorrido", (b) =>
        reemplazarUnico(b, "timeout-minutes: 25", "timeout-minutes: 15"),
      ),
    esperado: ["recorrido", "el tope por fragmento"],
  },
  {
    nombre: "«recorrido» deja de correr `npm run test:recorrido`",
    alterar: (t) =>
      enJob(t, "recorrido", (b) =>
        reemplazarUnico(b, "- run: npm run test:recorrido\n", "- run: npm run otra-cosa\n"),
      ),
    esperado: ["recorrido", "el comando de pruebas"],
  },
  {
    nombre:
      "«pruebas» pierde el ajuste de max_locks_per_transaction (volvería la tabla de locks chica)",
    alterar: (t) =>
      enJob(t, "pruebas", (b) =>
        reemplazarUnico(
          b,
          "ALTER SYSTEM SET max_locks_per_transaction = 256",
          "ALTER SYSTEM SET max_locks_per_transaction = 64",
        ),
      ),
    esperado: ["pruebas", "el ajuste a 256"],
  },
  {
    nombre:
      "«pruebas» pierde el ajuste de los locks de predicado (el 53200 de las transacciones SERIALIZABLE volvería)",
    alterar: (t) =>
      enJob(t, "pruebas", (b) =>
        reemplazarUnico(
          b,
          "ALTER SYSTEM SET max_pred_locks_per_transaction = 512",
          "ALTER SYSTEM SET max_pred_locks_per_transaction = 64",
        ),
      ),
    esperado: ["pruebas", "locks de predicado a 512"],
  },
  {
    nombre:
      "«estabilidad» ajusta los locks pero no reinicia el contenedor (el ajuste no se aplicaría)",
    alterar: (t) =>
      enJob(t, "estabilidad", (b) => reemplazarUnico(b, /^ +docker restart .*\n/m, "")),
    esperado: ["estabilidad", "el reinicio del contenedor"],
  },
  {
    nombre: "«pruebas» no comprueba que el valor quedó (correría con la tabla chica sin saberlo)",
    alterar: (t) =>
      enJob(t, "pruebas", (b) =>
        reemplazarUnico(b, /^ +test "\$\(psql .*SHOW max_locks_per_transaction.*\n/m, ""),
      ),
    esperado: ["pruebas", "la comprobación del valor"],
  },
  {
    nombre: "«pruebas» no espera a que el Postgres vuelva a aceptar conexiones tras el reinicio",
    alterar: (t) =>
      enJob(t, "pruebas", (b) => reemplazarUnico(b, /^ +for i in \$\(seq 1 60\).*\n/m, "")),
    esperado: ["pruebas", "la espera"],
  },
  {
    nombre: "«pruebas» cambia de Postgres (la versión de Neon es la 18)",
    alterar: (t) =>
      enJob(t, "pruebas", (b) =>
        reemplazarLiteralUnico(b, `image: ${IMAGEN_DE_POSTGRES}`, "image: postgres:17"),
      ),
    esperado: ["pruebas", "Postgres 18"],
  },
  {
    nombre: "«estabilidad» vuelve a 12 copias en un pull request",
    alterar: (t) =>
      reemplazarUnico(t, "github.event_name == 'pull_request' && '[1, 2, 3]' || ", ""),
    esperado: ["estabilidad", "la matriz de copias"],
  },
  {
    nombre: "«estabilidad» queda con 3 copias también en la nocturna",
    alterar: (t) =>
      reemplazarUnico(t, "'[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]') }}", "'[1, 2, 3]') }}"),
    esperado: ["estabilidad", "la matriz de copias"],
  },
  {
    nombre: "«estabilidad» queda con una sola copia en un pull request",
    alterar: (t) => reemplazarUnico(t, "'[1, 2, 3]' ||", "'[1]' ||"),
    esperado: ["estabilidad", "la matriz de copias"],
  },
  {
    nombre: "«estabilidad» vuelve a correr cada copia entera (sin matriz de fragmentos)",
    alterar: (t) => reemplazarUnico(t, /^ {8}fragmento: .*\n/m, ""),
    esperado: ["estabilidad", "la matriz de fragmentos"],
  },
  {
    nombre: "«estabilidad» corre un solo fragmento por copia (la mitad de las pruebas se perdería)",
    alterar: (t) =>
      reemplazarUnico(t, '        fragmento: ["1/2", "2/2"]', '        fragmento: ["1/2"]'),
    esperado: ["estabilidad", "la matriz de fragmentos"],
  },
  {
    nombre: "«estabilidad» pasa un total que no es 2 (el reparto dejaría archivos sin correr)",
    alterar: (t) =>
      reemplazarUnico(t, '        fragmento: ["1/2", "2/2"]', '        fragmento: ["1/3", "2/3"]'),
    esperado: ["estabilidad", "la matriz de fragmentos"],
  },
  {
    nombre: "«estabilidad» no pasa el fragmento a Vitest (cada fragmento correría la copia entera)",
    alterar: (t) =>
      enJob(t, "estabilidad", (bloque) =>
        reemplazarUnico(bloque, /^ +PEDERNAL_FRAGMENTO: \$\{\{ matrix\.fragmento \}\}\n/m, ""),
      ),
    esperado: ["estabilidad", "PEDERNAL_FRAGMENTO"],
  },
  {
    nombre: "«estabilidad» cambia el comando de las pruebas (otra carpeta o `npm test`)",
    alterar: (t) =>
      enJob(t, "estabilidad", (bloque) =>
        reemplazarUnico(bloque, "- run: npx vitest run test/integracion", "- run: npm test"),
      ),
    esperado: ["estabilidad", "el comando de pruebas"],
  },
  {
    nombre: "«estabilidad» pierde su matriz de copias",
    alterar: (t) => reemplazarUnico(t, /^ {8}corrida: .*\n/m, ""),
    esperado: ["estabilidad", "(ninguna)"],
  },
  {
    nombre: "ampliar el if de «mutacion» para que además se saltee",
    alterar: (t) =>
      reemplazarUnico(
        t,
        "needs.mutacion-plan.outputs.hay == 'true'",
        "needs.mutacion-plan.outputs.hay == 'true' && false",
      ),
    esperado: ["«mutacion»", "debe ser"],
  },
  {
    nombre: "el job «guardian» pierde el if de su paso de vigilancia (correría siempre y sin base)",
    alterar: (t) =>
      enJob(t, "guardian", (b) =>
        reemplazarUnico(
          b,
          "      - name: Vigilancia de la versión anterior (no se debilita lo que la base exigía)\n        if: github.event_name == 'pull_request'\n",
          "      - name: Vigilancia de la versión anterior (no se debilita lo que la base exigía)\n",
        ),
      ),
    esperado: ["«guardian»", "los `if` de sus pasos"],
  },
  {
    nombre: "el job «guardian» saltea el guardián del cambio con un if de paso",
    alterar: (t) =>
      enJob(t, "guardian", (b) =>
        reemplazarUnico(
          b,
          "      - name: Guardián del cambio (la versión nueva)\n",
          "      - name: Guardián del cambio (la versión nueva)\n        if: false\n",
        ),
      ),
    esperado: ["«guardian»", "los `if` de sus pasos"],
  },
  {
    nombre: "continue-on-error en el paso que corre el guardián",
    alterar: (t) =>
      enJob(t, "guardian", (b) =>
        reemplazarUnico(
          b,
          "        run: node arquitectura/contratos/guardian.cjs\n",
          "        run: node arquitectura/contratos/guardian.cjs\n        continue-on-error: true\n",
        ),
      ),
    esperado: ["«guardian»", "continue-on-error"],
  },
  {
    nombre: "cambiar el if: always() del gate por success()",
    alterar: (t) => enJob(t, "gate", (b) => reemplazarUnico(b, "if: always()", "if: success()")),
    esperado: ["«gate»", "always()"],
  },
  {
    nombre: "quitar el if: always() del gate",
    alterar: (t) => enJob(t, "gate", (b) => reemplazarUnico(b, "    if: always()\n", "")),
    esperado: ["«gate»", "always()"],
  },
  {
    nombre: "paso con if: false en el job «pruebas»",
    alterar: (t) =>
      enJob(t, "pruebas", (b) =>
        reemplazarUnico(b, "      - run: npm test", "      - if: false\n        run: npm test"),
      ),
    esperado: ["«pruebas»", "if"],
  },
  {
    nombre: "agregar un if de paso nuevo al job «componentes»",
    alterar: (t) =>
      enJob(t, "componentes", (b) =>
        reemplazarUnico(
          b,
          "      - run: npm run test:componentes",
          "      - if: false\n        run: npm run test:componentes",
        ),
      ),
    esperado: ["«componentes»", "if"],
  },
  ...CON_TOPE.map((id): Caso => ({
    nombre: `quitar timeout-minutes del job «${id}»`,
    alterar: (t) => sinTimeout(t, id),
    esperado: [`«${id}»`, "timeout-minutes"],
  })),
  {
    nombre: "timeout-minutes: 0 en «estatico»",
    alterar: (t) =>
      enJob(t, "estatico", (b) => reemplazarUnico(b, "timeout-minutes: 15", "timeout-minutes: 0")),
    esperado: ["«estatico»", "timeout-minutes"],
  },
  ...CLASIFICACION.obligatorios.map((id): Caso => ({
    nombre: `renombrar el job obligatorio «${id}»`,
    alterar: (t) => reemplazarUnico(t, `\n  ${id}:\n`, `\n  ${id}-v2:\n`),
    esperado: [`«${id}»`, "no existe en ci.yml"],
  })),
  ...TODOS.map((id): Caso => ({
    nombre: `borrar el job «${id}»`,
    alterar: (t) => sinJob(t, id),
    esperado: [`«${id}»`, "no existe en ci.yml"],
  })),
  {
    nombre: "cambiar el nombre visible del gate (deja de ser el chequeo requerido)",
    alterar: (t) => enJob(t, "gate", (b) => reemplazarUnico(b, "name: Gate", "name: Gate final")),
    esperado: ["«gate»", "«Gate»"],
  },
  {
    nombre: "el gate deja de ejecutar evaluar-gate.cjs",
    alterar: (t) =>
      reemplazarUnico(t, "run: node arquitectura/evaluar-gate.cjs", "run: echo todo bien"),
    esperado: ["«gate»", "evaluar-gate"],
  },
  {
    nombre: "el gate deja de pasarle needs a evaluar-gate.cjs",
    alterar: (t) => reemplazarUnico(t, "NEEDS: >-", "NEEDS_VIEJO: >-"),
    esperado: ["«gate»", "NEEDS"],
  },
  {
    nombre: "el gate vuelve a pasar `toJSON(needs)` entero (no entra en una variable de entorno)",
    alterar: (t) => reemplazarUnico(t, "NEEDS: >-", "NEEDS: ${{ toJSON(needs) }}\n          X: >-"),
    esperado: ["«gate»", "NEEDS"],
  },
  {
    nombre: "a NEEDS le falta el resultado de un job",
    alterar: (t) => reemplazarUnico(t, '"web": { "result": ${{ toJSON(needs.web.result) }} },', ""),
    esperado: ["«gate»", "NEEDS"],
  },
  {
    nombre: "NEEDS informa un job con el resultado de otro",
    alterar: (t) =>
      reemplazarUnico(t, "toJSON(needs.pruebas.result)", "toJSON(needs.estatico.result)"),
    esperado: ["«gate»", "NEEDS"],
  },
  {
    nombre: "a NEEDS le falta una salida del plan que el Gate lee",
    alterar: (t) =>
      reemplazarUnico(t, ', "toca_web": ${{ toJSON(needs.mutacion-plan.outputs.toca_web) }}', ""),
    esperado: ["«gate»", "NEEDS"],
  },
  {
    nombre: "NEEDS suma una salida grande del plan",
    alterar: (t) =>
      reemplazarUnico(
        t,
        '"hay": ${{',
        '"grupos": ${{ toJSON(needs.mutacion-plan.outputs.grupos) }}, "hay": ${{',
      ),
    esperado: ["«gate»", "NEEDS"],
  },
  {
    nombre:
      "cancelar solo los pull requests (un push a main no cancelaría al anterior: ~475 min de máquina en cola por merge)",
    alterar: (t) =>
      reemplazarUnico(
        t,
        "cancel-in-progress: ${{ github.event_name != 'schedule' }}",
        "cancel-in-progress: ${{ github.event_name == 'pull_request' }}",
      ),
    esperado: ["concurrencia", "cancel-in-progress"],
  },
  {
    nombre: "cancelar siempre (la corrida nocturna podría cancelarse)",
    alterar: (t) =>
      reemplazarUnico(
        t,
        "cancel-in-progress: ${{ github.event_name != 'schedule' }}",
        "cancel-in-progress: true",
      ),
    esperado: ["concurrencia", "cancel-in-progress"],
  },
  {
    nombre:
      "un grupo único por rama (push y nocturna de main vuelven a compartir cola, y la nocturna cancelaría o sería cancelada)",
    alterar: (t) => reemplazarUnico(t, /^ {2}group: ci-.*\n/m, "  group: ci-${{ github.ref }}\n"),
    esperado: ["concurrencia", "group"],
  },
  {
    nombre:
      "quitar el bloque concurrency (los pull requests dejarían de cancelar a la corrida vieja)",
    alterar: (t) =>
      reemplazarUnico(t, /^concurrency:\n {2}group: .*\n {2}cancel-in-progress: .*\n/m, ""),
    esperado: ["concurrencia"],
  },
  {
    nombre: "el Gate deja de recibir el evento",
    alterar: (t) => reemplazarUnico(t, "          EVENTO: ${{ github.event_name }}\n", ""),
    esperado: ["«gate»", "EVENTO"],
  },
  {
    nombre: "ci.yml sin sección jobs",
    alterar: (t) => t.replace(/^jobs:\s*$/m, "trabajos:"),
    esperado: ["no se pudo leer"],
  },
  {
    nombre: "dos jobs con el mismo nombre",
    alterar: (t) =>
      reemplazarUnico(t, "\n  gate:\n", "\n  pruebas:\n    runs-on: ubuntu-latest\n\n  gate:\n"),
    esperado: ["no se pudo leer", "duplicado"],
  },
];

describe("ci.yml y el Gate", () => {
  it("lo que se le pasa al Gate no depende de los grupos de mutación y queda lejos del tope de Linux por variable de entorno", () => {
    // Lista EXACTA: las cuatro son banderas. `grupos` y `paquetes` crecen con cada grupo de mutación (unos 695 bytes por grupo) y no pueden volver, ni declarándolos en `SALIDAS_DEL_PLAN` y en ci.yml a la vez.
    expect([...gate.SALIDAS_DEL_PLAN].sort()).toEqual([
      "estabilidad",
      "hay",
      "liviano",
      "toca_web",
    ]);
    const gateDelCI = leerJobs(CI).get("gate");
    // El peor valor de cada campo: el resultado más largo y la bandera más larga.
    const peor = armarNeeds(gateDelCI?.texto ?? "", (e) =>
      e.endsWith(".result)") ? '"cancelled"' : '"false"',
    );
    expect(peor).not.toBeNull();
    // 2 KiB contra 131.072: sumar un job cuesta unos 60 bytes.
    expect(Buffer.byteLength(peor ?? "", "utf8")).toBeLessThan(2048);
  });

  it("el ci.yml real coincide con las listas de evaluar-gate.cjs", () => {
    expect(verificarCI(CI)).toEqual([]);
  });

  it("el lector entiende el ci.yml real: sus jobs y el needs del gate", () => {
    const jobs = leerJobs(CI);
    expect([...jobs.keys()].sort()).toEqual([...TODOS].sort());
    expect([...(jobs.get("gate")?.needs ?? [])].sort()).toEqual([...SIN_GATE].sort());
    expect(jobs.get("estabilidad")?.si).toBe(SI_DE_JOB_ESPERADO["estabilidad"]?.si);
    expect(jobs.get("estabilidad")?.needs).toEqual(["mutacion-plan"]);
    expect(jobs.get("componentes")?.siDePasos).toHaveLength(2);
    expect(jobs.get("mutacion")?.timeout).toBe("90");
    expect(jobs.get("guardian")?.nombre).toBe("Guardián de contratos");
    expect(jobs.get("guardian")?.timeout).toBe("10");
    expect(jobs.get("guardian")?.siDePasos).toEqual([
      "github.event_name == 'pull_request'",
      "github.event_name == 'pull_request'",
    ]);
  });

  it("el guardián es obligatorio para el Gate y corre el del cambio y la vigilancia de la base", () => {
    expect(gate.OBLIGATORIOS).toContain("guardian");
    const cuerpo = leerJobs(CI).get("guardian")?.texto ?? "";
    expect(cuerpo).toContain("run: node arquitectura/contratos/guardian.cjs");
    expect(cuerpo).toContain("ref: ${{ github.event.pull_request.base.sha }}");
    expect(cuerpo).toContain("path: base");
    expect(cuerpo).toContain("node base/arquitectura/contratos/no-debilitar.cjs --arbol .");
    // Sin secretos ni credenciales persistidas en ningún checkout del job.
    expect(cuerpo).not.toContain("secrets.");
    expect((cuerpo.match(/persist-credentials: false/g) ?? []).length).toBe(2);
  });

  it("la rama base se extrae DESPUÉS de correr el guardián (su `base/` anidado sería una ruta sin clase)", () => {
    const cuerpo = leerJobs(CI).get("guardian")?.texto ?? "";
    const corre = cuerpo.indexOf("run: node arquitectura/contratos/guardian.cjs");
    const extrae = cuerpo.indexOf("path: base");
    expect(corre).toBeGreaterThan(-1);
    expect(extrae).toBeGreaterThan(corre);
  });

  it("la concurrencia: los pull requests y los push a main cancelan a su corrida vieja; la nocturna nunca se cancela ni cancela", () => {
    const { grupo, cancelar } = leerConcurrencia(CI);
    expect(grupo).toBe(GRUPO_ESPERADO);
    expect(cancelar).toBe(CANCELAR_ESPERADO);
    // Lo que importa, evaluando las dos expresiones para cada evento (con el único operador que usan).
    const pr1 = decisionDeConcurrencia({
      evento: "pull_request",
      ref: "refs/pull/7/merge",
      sha: "a",
    });
    const pr2 = decisionDeConcurrencia({
      evento: "pull_request",
      ref: "refs/pull/7/merge",
      sha: "b",
    });
    const otroPr = decisionDeConcurrencia({
      evento: "pull_request",
      ref: "refs/pull/8/merge",
      sha: "a",
    });
    expect(pr1.grupo).toBe(pr2.grupo); // mismo PR, otro push: misma cola, la vieja se cancela
    expect(pr1.cancelar).toBe(true);
    expect(pr1.grupo).not.toBe(otroPr.grupo);
    const push1 = decisionDeConcurrencia({ evento: "push", ref: "refs/heads/main", sha: "a" });
    const push2 = decisionDeConcurrencia({ evento: "push", ref: "refs/heads/main", sha: "b" });
    expect(push1.grupo).toBe(push2.grupo); // dos merges seguidos: misma cola, la corrida del primero se cancela
    expect(push1.cancelar).toBe(true);
    expect(push2.cancelar).toBe(true);
    const noche1 = decisionDeConcurrencia({ evento: "schedule", ref: "refs/heads/main", sha: "b" });
    const noche2 = decisionDeConcurrencia({ evento: "schedule", ref: "refs/heads/main", sha: "c" });
    expect(noche1.cancelar).toBe(false);
    expect(noche1.grupo).not.toBe(noche2.grupo); // cada nocturna en su propio grupo: nada la reemplaza
    // Ni un push a main ni un pull request comparten grupo con la nocturna ni entre sí.
    expect(new Set([push1.grupo, noche1.grupo, pr1.grupo]).size).toBe(3);
  });

  it("el Gate recibe el evento (sin él no puede saber si saltar Estabilidad es legítimo)", () => {
    expect(leerJobs(CI).get("gate")?.texto).toContain("EVENTO: ${{ github.event_name }}");
  });

  it("CI liviano: el Gate recibe la rama base del contexto de GitHub y el plan recibe base y origen por el entorno (nunca dentro de un comando)", () => {
    const jobs = leerJobs(CI);
    expect(jobs.get("gate")?.texto).toContain("BASE_DEL_PR: ${{ github.base_ref }}");
    const plan = jobs.get("mutacion-plan")?.texto ?? "";
    expect(plan).toContain("BASE_DEL_PR: ${{ github.base_ref }}");
    expect(plan).toContain("ORIGEN_DEL_PR: ${{ github.head_ref }}");
    expect(plan).toContain("liviano: ${{ steps.plan.outputs.liviano }}");
    expect(plan).toContain("toca_web: ${{ steps.plan.outputs.toca_web }}");
    // Ninguna rama ni título entra a un `run:` (inyección por el nombre de una rama).
    expect(CI).not.toMatch(/run:[^\n]*\$\{\{\s*github\.(base_ref|head_ref)/);
  });

  it("CI liviano: web, componentes y recorrido esperan al plan, que dice si el cambio toca la web; siguen exigidos por el Gate", () => {
    const jobs = leerJobs(CI);
    for (const id of ["web", "componentes", "recorrido"]) {
      expect(jobs.get(id)?.needs, id).toEqual(["mutacion-plan"]);
      expect(jobs.get(id)?.si, id).toBe(SI_DE_LA_WEB.si);
      expect(gate.OBLIGATORIOS, id).toContain(id);
    }
  });

  it("estabilidad repite 3 copias en un pull request y 12 en la nocturna y a pedido (y sigue exigida por el Gate)", () => {
    const expresion = leerMatrizDeEstabilidad(CI) ?? "";
    const forma =
      /^\$\{\{ fromJSON\(github\.event_name == 'pull_request' && '(\[[\d, ]+\])' \|\| '(\[[\d, ]+\])'\) \}\}$/.exec(
        expresion,
      );
    expect(forma, expresion).not.toBeNull();
    const [, enPr, enElResto] = forma ?? [];
    const copias = (lista: string | undefined): number[] => JSON.parse(lista ?? "[]") as number[];
    for (const [evento, cuantas] of Object.entries(COPIAS_DE_ESTABILIDAD)) {
      const lista = copias(evento === "pull_request" ? enPr : enElResto);
      expect(lista, evento).toEqual(Array.from({ length: cuantas }, (_, i) => i + 1));
    }
    // El job sigue siendo obligatorio para el Gate y espera al plan (el plan sigue decidiendo si corre en un pull request).
    expect(gate.OBLIGATORIOS.concat(CLASIFICACION.tratadosAparte)).toContain("estabilidad");
    expect(leerJobs(CI).get("estabilidad")?.needs).toEqual(["mutacion-plan"]);
    expect(leerJobs(CI).get("gate")?.needs).toContain("estabilidad");
  });

  it("el workflow no usa pull_request_target ni secretos (la base y el PR corren sin credenciales)", () => {
    expect(CI).not.toContain("pull_request_target");
    expect(CI).not.toMatch(/secrets\./);
  });

  it("evaluarGate pide de verdad cada job de las listas y el de mutación", () => {
    const verde: Record<string, { result: string; outputs?: Record<string, string> }> =
      Object.fromEntries(SIN_GATE.map((id) => [id, { result: "success" }]));
    verde["mutacion-plan"] = { result: "success", outputs: { hay: "true" } };
    expect(gate.evaluarGate(verde)).toEqual([]);
    for (const id of SIN_GATE) {
      const caido = { ...verde, [id]: { ...verde[id], result: "failure" } };
      expect(
        gate.evaluarGate(caido).some((p) => p.startsWith(`${id}:`)),
        `si «${id}» cae, evaluarGate lo tiene que reportar`,
      ).toBe(true);
    }
  });
});

describe("gate-rapido.yml: sus pruebas se reparten igual que las de ci.yml", () => {
  const RAPIDO = readFileSync(
    join(import.meta.dirname, "../../.github/workflows/gate-rapido.yml"),
    "utf8",
  );
  it("cumple la misma estructura de fragmentos", () => {
    expect(problemasDeLosFragmentos(RAPIDO, "gate-rapido.yml")).toEqual([]);
  });
  it("su job `pruebas` también sube los locks del Postgres (misma mecánica que ci.yml)", () => {
    expect(problemasDeLosLocks(RAPIDO, "gate-rapido.yml", ["pruebas"])).toEqual([]);
    expect(
      problemasDeLosLocks(
        RAPIDO.replace("ALTER SYSTEM SET max_locks_per_transaction = 256", "SELECT 1"),
        "gate-rapido.yml",
        ["pruebas"],
      ),
    ).toHaveLength(1);
  });
  it("sin la matriz o con otro tope, falla", () => {
    expect(
      problemasDeLosFragmentos(
        RAPIDO.replace("shard: [1, 2, 3, 4]", "shard: [1]"),
        "gate-rapido.yml",
      ),
    ).toHaveLength(1);
    expect(
      problemasDeLosFragmentos(
        RAPIDO.replace("timeout-minutes: 30\n    strategy", "timeout-minutes: 15\n    strategy"),
        "gate-rapido.yml",
      ).join(),
    ).toContain("el tope por fragmento");
  });
});

describe("el Gate ve el agregado de los fragmentos de `pruebas` (fail-closed)", () => {
  it("un fragmento fallido, cancelado o saltado deja `pruebas` en rojo para el Gate", () => {
    const verde: Record<string, { result: string; outputs?: Record<string, string> }> =
      Object.fromEntries(SIN_GATE.map((id) => [id, { result: "success" }]));
    verde["mutacion-plan"] = { result: "success", outputs: { hay: "true", reloj: "true" } };
    expect(gate.evaluarGate(verde)).toEqual([]);
    for (const result of ["failure", "cancelled", "skipped"]) {
      expect(gate.evaluarGate({ ...verde, pruebas: { result } }), result).toContain(
        `pruebas: ${result}`,
      );
    }
  });
});

describe("el Gate ve el agregado de los fragmentos de `recorrido` (fail-closed)", () => {
  it("un fragmento fallido o cancelado deja `recorrido` en rojo para el Gate", () => {
    const verde: Record<string, { result: string; outputs?: Record<string, string> }> =
      Object.fromEntries(SIN_GATE.map((id) => [id, { result: "success" }]));
    verde["mutacion-plan"] = { result: "success", outputs: { hay: "true", reloj: "true" } };
    expect(gate.evaluarGate(verde)).toEqual([]);
    for (const result of ["failure", "cancelled"]) {
      expect(gate.evaluarGate({ ...verde, recorrido: { result } }), result).toContain(
        `recorrido: ${result}`,
      );
    }
  });
});

describe("ci.yml y el Gate: alteraciones en memoria que la prueba tiene que detectar", () => {
  it.each(CASOS)("$nombre", ({ alterar, esperado, clasificacion }) => {
    const alterado = alterar(CI);
    if (clasificacion === undefined) expect(alterado).not.toBe(CI);
    const problemas = verificarCI(alterado, clasificacion);
    expect(problemas.length).toBeGreaterThan(0);
    expect(
      problemas.some((p) => esperado.every((fragmento) => p.includes(fragmento))),
      `ningún problema dice ${JSON.stringify(esperado)}:\n${problemas.join("\n")}`,
    ).toBe(true);
  });
});
