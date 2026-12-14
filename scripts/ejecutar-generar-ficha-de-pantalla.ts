import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";

/**
 * Lo que hace `scripts/generar-ficha-de-pantalla.ts` (`npm run pantallas:nueva-ficha`), separado de su arranque para
 * probarlo con todo inyectado (mismo patrón que `ejecutar-migracion.ts`). Dado el nombre de una pantalla NUEVA y su
 * módulo, arma el ESQUELETO de su ficha (`src/capacidades/pantallas/ficha-de-<nombre>.ts`, forma mecánica: archivos,
 * rutas, botones, estados y textos con su fuente) y, lo mínimo que se puede completar SIN inventar nada, las entradas
 * de los registros obligatorios:
 *  - `arquitectura/pantallas/funciones.json`: cada `--funcion` dada, CON_PANTALLA si la página de `--ruta` ya existe
 *    (un `page.tsx` real), o SOLO_SERVIDOR (deuda con motivo, tramo y vencimiento de 90 días) si todavía no existe.
 *  - `arquitectura/pantallas/alcanzabilidad.json`: si la página de `--ruta` ya existe, se la declara `huerfana`
 *    (motivo «pantalla nueva, falta el enlace real desde el menú», con el mismo vencimiento): es la verdad mecánica
 *    hasta que alguien escriba el enlace real desde el menú, que es una decisión de diseño que este script no toma.
 *
 * NUNCA genera código de UI (ni React ni acciones de servidor), ni adivina botones, estados, textos de catálogo ni
 * campos de entrada: esos son negocio y quedan como placeholders bien visibles en la ficha, con un aviso de qué falta
 * completar a mano (textos con su fuente en `src/capacidades/vocabulario/catalogo-<área>.ts`; campos con su dato en
 * `src/capacidades/datos/registro.ts`). Antes de cualquier escritura se valida TODO (nombre, módulo, rutas, choques
 * con lo ya registrado): o se escribe todo, o no se escribe nada (nunca una ficha a medio registrar).
 *
 * Por qué no reusa `test/arquitectura/alcanzabilidad-apoyo.ts` para ubicar las páginas reales: esa es una herramienta
 * de PRUEBA (análisis de enlaces por AST) y un script de `scripts/` no depende de `test/`, para no acoplar un
 * comando de operación a un soporte que puede cambiar de forma con cada regla nueva. Lo que hace falta acá es mucho
 * más chico (encontrar el `page.tsx` de una ruta) y se repite con una copia mínima, igual que `sumarDias` ya se
 * repite entre los soportes de prueba de pantallas.
 */

const DIAS_MAXIMOS_DE_DEUDA = 90;
const RE_NOMBRE = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
const RE_MODULO = /^[a-z][a-z0-9_]*$/;
// Lista de PERMITIDOS, no de prohibidos (CLAUDE.md «Todo nace cerrado»): letras, dígitos, `._-/[]` (lo que ya
// aparece en las rutas reales de funciones.json y alcanzabilidad.json, con segmentos dinámicos como `[id]` o
// catch-all `[...ruta]`), nunca "todo menos espacio" (`\S`).
const RE_RUTA = /^(web|plataforma):\/[A-Za-z0-9_.[\]/-]*$/;
const RE_FUNCION = /^[a-z][a-zA-Z0-9]*\.[a-zA-Z][a-zA-Z0-9]*$/;

export type OpcionesDeFicha = Readonly<{
  nombre: string;
  modulo: string;
  ruta?: string | undefined;
  funciones?: readonly string[] | undefined;
  archivos?: readonly string[] | undefined;
}>;

const esObjeto = (valor: unknown): valor is Record<string, unknown> =>
  typeof valor === "object" && valor !== null && !Array.isArray(valor);

export type ResultadoDeGeneracion = Readonly<{
  archivoDeFicha: string;
  funcionesRegistradas: readonly string[];
  huerfanaAgregada: string | null;
  avisos: readonly string[];
}>;

export type SalidaDeGeneracion =
  | Readonly<{ ok: true; resultado: ResultadoDeGeneracion }>
  | Readonly<{ ok: false; problemas: readonly string[] }>;

/** Hoy, hora de Argentina (UTC-3), en `AAAA-MM-DD`. Inyectable para que las pruebas no dependan del reloj real. */
export const hoyEnArgentina = (): string =>
  new Date().toLocaleDateString("en-CA", { timeZone: "America/Argentina/Buenos_Aires" });

function sumarDias(fecha: string, dias: number): string {
  const f = new Date(`${fecha}T00:00:00Z`);
  f.setUTCDate(f.getUTCDate() + dias);
  return f.toISOString().slice(0, 10);
}

function pascalDesdeKebab(nombre: string): string {
  return nombre
    .split("-")
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join("");
}

function mayusculasDesdeKebab(nombre: string): string {
  return nombre.toUpperCase().replaceAll("-", "_");
}

// ------------------------------------------------------------------------------------------------------------------
// Ubicar páginas reales (copia mínima y de solo lectura de la idea de `describirPagina`; ver comentario de arriba).

type PaginaReal = Readonly<{ id: string; archivo: string }>;

function recorrerPageTsx(carpeta: string, salida: string[]): void {
  if (!existsSync(carpeta)) return;
  for (const e of readdirSync(carpeta, { withFileTypes: true })) {
    const ruta = join(carpeta, e.name);
    if (e.isDirectory()) {
      if (e.name !== "node_modules" && e.name !== ".next") recorrerPageTsx(ruta, salida);
    } else if (e.name === "page.tsx") salida.push(ruta);
  }
}

/** El id (`web:/s/app/caja`) de cada `page.tsx` real de `apps/web` y `apps/plataforma`, con su archivo. */
function paginasReales(raiz: string): readonly PaginaReal[] {
  const archivos: string[] = [];
  for (const app of ["web", "plataforma"])
    recorrerPageTsx(join(raiz, "apps", app, "app"), archivos);
  return archivos.map((archivo) => {
    const relativo = relative(raiz, archivo).split(sep).join("/");
    const m = /^apps\/(web|plataforma)\/app\/(.*)\/page\.tsx$/.exec(relativo);
    const app = m?.[1] ?? "";
    const segmentos = (m?.[2] ?? "").split("/").filter((s) => !/^\(.*\)$/.test(s));
    return { id: `${app}:/${segmentos.join("/")}`, archivo: relativo };
  });
}

/** La parte pública de una ruta (`web:/s/app/caja` → `/caja`; `plataforma:/planes` → `/planes`), para el campo `rutas` de la ficha. */
function rutaPublicaDesdeId(ruta: string): string {
  const sinApp = ruta.replace(/^(web|plataforma):/, "");
  const sinSuperficie = sinApp.startsWith("/s/app") ? sinApp.slice("/s/app".length) : sinApp;
  return sinSuperficie === "" ? "/" : sinSuperficie;
}

// ------------------------------------------------------------------------------------------------------------------
// Validación (nunca escribe nada; solo junta problemas)

function validarOpciones(opciones: OpcionesDeFicha): string[] {
  const problemas: string[] = [];
  if (!RE_NOMBRE.test(opciones.nombre)) {
    problemas.push(
      "--nombre tiene que ser minúsculas con guiones, como las fichas existentes (por ejemplo «medios-de-pago»)",
    );
  }
  if (!RE_MODULO.test(opciones.modulo)) {
    problemas.push(
      "--modulo tiene que ser minúsculas (letras, números y «_»), por ejemplo «ventas»",
    );
  }
  if (opciones.ruta !== undefined && !RE_RUTA.test(opciones.ruta)) {
    problemas.push(
      '--ruta tiene que empezar con "web:/" o "plataforma:/" (como en funciones.json)',
    );
  }
  const funciones = opciones.funciones ?? [];
  if (funciones.length > 0 && opciones.ruta === undefined) {
    problemas.push(
      "--funcion necesita --ruta: sin ruta no hay nada que registrar en funciones.json",
    );
  }
  for (const funcion of funciones) {
    if (!RE_FUNCION.test(funcion)) {
      problemas.push(`--funcion «${funcion}» tiene que tener forma «area.nombre»`);
    } else if (!funcion.startsWith(`${opciones.modulo}.`)) {
      problemas.push(
        `--funcion «${funcion}» no empieza con «${opciones.modulo}.» (el módulo dado); revisá que no sea un error de tipeo`,
      );
    }
  }
  if (new Set(funciones).size !== funciones.length) problemas.push("hay un --funcion repetido");
  return problemas;
}

// ------------------------------------------------------------------------------------------------------------------
// El contenido de la ficha

function contenidoDeLaFicha(
  opciones: OpcionesDeFicha,
  archivosFinal: readonly string[],
  rutasFinal: readonly string[],
  hoy: string,
): string {
  const pascal = pascalDesdeKebab(opciones.nombre);
  const mayus = mayusculasDesdeKebab(opciones.nombre);
  const listaDeArchivos =
    archivosFinal.length === 0
      ? "[]"
      : `[\n${archivosFinal.map((a) => `    ${JSON.stringify(a)},`).join("\n")}\n  ]`;
  const listaDeRutas =
    rutasFinal.length === 0 ? "[]" : `[${rutasFinal.map((r) => JSON.stringify(r)).join(", ")}]`;
  return `import type { ClaveAccion } from "../modulos/catalogo";
import type { ClaveDeTexto } from "../vocabulario/catalogo";

/**
 * ESQUELETO de la ficha de la pantalla «${opciones.nombre}» (módulo ${opciones.modulo}), generado el ${hoy} por
 * \`npm run pantallas:nueva-ficha\` (\`scripts/ejecutar-generar-ficha-de-pantalla.ts\`). El script arma la FORMA
 * (archivos, rutas, botones, estados y textos con su fuente) pero NUNCA inventa negocio: nace EN_CONSTRUCCION, sin
 * botones, estados ni textos reales. Antes de pasarla a TERMINADA, completá a mano, con su fuente (una fila del
 * dueño o un DEC):
 *  - \`archivos\`: sumá cada archivo real de la pantalla que falte.
 *  - \`botones\`, \`estados\` y \`textos\`: con su acción de permiso y su fuente; todo texto nuevo va también al
 *    catálogo (\`src/capacidades/vocabulario/catalogo-${opciones.modulo}.ts\`, con \`usos\` y \`fuente\`).
 *  - Todo campo de entrada usa un dato ya registrado en \`src/capacidades/datos/registro.ts\` (o uno nuevo).
 * Previene: una pantalla sin ficha (regla «ficha obligatoria») y una ficha que se da por terminada sin textos con
 * fuente verificable.
 */

type FuenteDeTexto = Readonly<{ decidio: string; donde: string }>;
type TextoDeFicha = Readonly<{ usos: readonly string[]; fuente: FuenteDeTexto }>;
type BotonDeFicha = Readonly<{
  id: string;
  texto: ClaveDeTexto;
  hace: Readonly<{ navega: string }> | Readonly<{ envia: ClaveAccion }>;
  sinPermiso: "APAGADO" | "AUSENTE" | "OCULTO";
}>;

export type FichaDe${pascal} = Readonly<{
  archivos: readonly string[];
  rutas: readonly string[];
  botones: readonly BotonDeFicha[];
  estados: Readonly<Record<string, ClaveDeTexto | "GENERICO">>;
  textos: Readonly<Partial<Record<ClaveDeTexto, TextoDeFicha>>>;
  estadoDeLaFicha: "EN_CONSTRUCCION" | "TERMINADA";
}>;

export const FICHA_DE_${mayus} = {
  // TODO(ingeniero): completar con los archivos reales de la pantalla (los que ya se conocían al generar esta
  // ficha, si los hubo, ya están acá).
  archivos: ${listaDeArchivos},
  rutas: ${listaDeRutas},
  // TODO(ingeniero): botones reales (id, texto del catálogo, qué hace y la acción de permiso que envía).
  botones: [],
  // TODO(ingeniero): estados reales declarados (la clave del texto, o "GENERICO").
  estados: {},
  // TODO(ingeniero): cada texto propio con sus "usos" y su "fuente" (nunca un texto inventado por este script).
  textos: {},
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDe${pascal};
`;
}

// ------------------------------------------------------------------------------------------------------------------
// Los registros (funciones.json y alcanzabilidad.json): solo lo que se puede llenar sin inventar nada.

type RegistroDeFunciones = { funciones: Record<string, unknown> };
type RegistroDeAlcanzabilidad = {
  entradas: readonly { ruta: string }[];
  huerfanas: { ruta: string; motivo: string; vence: string }[];
};

function leerJson(
  archivo: string,
): Readonly<{ ok: true; valor: unknown }> | Readonly<{ ok: false; problema: string }> {
  if (!existsSync(archivo)) return { ok: false, problema: `${archivo}: no existe` };
  try {
    return { ok: true, valor: JSON.parse(readFileSync(archivo, "utf8")) };
  } catch {
    return { ok: false, problema: `${archivo}: no se puede leer como JSON` };
  }
}

function leerRegistroDeFunciones(
  archivo: string,
): Readonly<{ ok: true; valor: RegistroDeFunciones }> | Readonly<{ ok: false; problema: string }> {
  const leido = leerJson(archivo);
  if (!leido.ok) return leido;
  if (!esObjeto(leido.valor) || !esObjeto(leido.valor["funciones"])) {
    return { ok: false, problema: `${archivo}: tiene que ser { funciones: { ... } }` };
  }
  return { ok: true, valor: leido.valor as RegistroDeFunciones };
}

function leerRegistroDeAlcanzabilidad(
  archivo: string,
):
  | Readonly<{ ok: true; valor: RegistroDeAlcanzabilidad }>
  | Readonly<{ ok: false; problema: string }> {
  const leido = leerJson(archivo);
  if (!leido.ok) return leido;
  if (
    !esObjeto(leido.valor) ||
    !Array.isArray(leido.valor["entradas"]) ||
    !Array.isArray(leido.valor["huerfanas"])
  ) {
    return {
      ok: false,
      problema: `${archivo}: tiene que ser { entradas: [...], huerfanas: [...] }`,
    };
  }
  return { ok: true, valor: leido.valor as RegistroDeAlcanzabilidad };
}

function escribirJson(archivo: string, valor: unknown): void {
  mkdirSync(dirname(archivo), { recursive: true });
  writeFileSync(archivo, `${JSON.stringify(valor, null, 2)}\n`);
}

/**
 * Arma, sin escribir nada todavía, la entrada de `funciones.json` para cada `--funcion` (CON_PANTALLA si la página
 * ya existe; si no, SOLO_SERVIDOR con vencimiento). Si una función ya está registrada con un valor DISTINTO, es un
 * conflicto (no se pisa lo que ya existe); si está registrada con el MISMO valor, no hay nada que hacer (idempotente).
 */
function prepararFunciones(
  opciones: OpcionesDeFicha,
  registro: RegistroDeFunciones,
  paginaYaExiste: boolean,
  hoy: string,
): Readonly<{ problemas: string[]; nuevas: Record<string, unknown>; yaEstaban: string[] }> {
  const problemas: string[] = [];
  const nuevas: Record<string, unknown> = {};
  const yaEstaban: string[] = [];
  const ruta = opciones.ruta;
  for (const funcion of opciones.funciones ?? []) {
    const propuesta =
      paginaYaExiste && ruta !== undefined
        ? { estado: "CON_PANTALLA", ruta }
        : {
            estado: "SOLO_SERVIDOR",
            motivo: `Pantalla nueva (${opciones.nombre}) en construcción: la página todavía no existe. Ficha: src/capacidades/pantallas/ficha-de-${opciones.nombre}.ts.`,
            tramo: `Construir la pantalla de ${opciones.nombre} (módulo ${opciones.modulo}).`,
            vence: sumarDias(hoy, DIAS_MAXIMOS_DE_DEUDA),
          };
    const existente = registro.funciones[funcion];
    if (existente === undefined) {
      nuevas[funcion] = propuesta;
    } else if (JSON.stringify(existente) === JSON.stringify(propuesta)) {
      yaEstaban.push(funcion);
    } else {
      problemas.push(
        `«${funcion}» ya está registrada en funciones.json con otro valor; no se pisa a mano. Si hace falta cambiarla, hacelo vos.`,
      );
    }
  }
  return { problemas, nuevas, yaEstaban };
}

// ------------------------------------------------------------------------------------------------------------------

/**
 * Genera la ficha y, lo mínimo que se puede sin inventar nada, las entradas de los registros obligatorios. O se
 * valida y escribe todo, o no se escribe nada (nunca deja una ficha a medio registrar). Nunca pisa un archivo que
 * ya exista ni una entrada ya registrada con otro valor.
 */
export function generarFichaDePantalla(
  opcionesCrudas: OpcionesDeFicha,
  raiz: string,
  hoy: string = hoyEnArgentina(),
): SalidaDeGeneracion {
  const opciones: OpcionesDeFicha = {
    ...opcionesCrudas,
    nombre: opcionesCrudas.nombre.trim(),
    modulo: opcionesCrudas.modulo.trim(),
    ruta: opcionesCrudas.ruta?.trim(),
    funciones: (opcionesCrudas.funciones ?? []).map((f) => f.trim()),
    archivos: (opcionesCrudas.archivos ?? []).map((a) => a.trim()).filter((a) => a !== ""),
  };
  const problemas = validarOpciones(opciones);
  if (problemas.length > 0) return { ok: false, problemas };

  const archivoDeFicha = `src/capacidades/pantallas/ficha-de-${opciones.nombre}.ts`;
  if (existsSync(join(raiz, archivoDeFicha))) {
    return {
      ok: false,
      problemas: [`${archivoDeFicha}: ya existe; elegí otro --nombre o completá esa ficha a mano`],
    };
  }

  const paginas = opciones.ruta === undefined ? [] : paginasReales(raiz);
  const paginaDeLaRuta = paginas.find((p) => p.id === opciones.ruta);
  const paginaYaExiste = paginaDeLaRuta !== undefined;

  const archivosFinal = [
    ...new Set([
      ...(opciones.archivos ?? []),
      ...(paginaDeLaRuta === undefined ? [] : [paginaDeLaRuta.archivo]),
    ]),
  ];
  const rutasFinal = opciones.ruta === undefined ? [] : [rutaPublicaDesdeId(opciones.ruta)];

  const archivoDeFunciones = join(raiz, "arquitectura/pantallas/funciones.json");
  const archivoDeAlcanzabilidad = join(raiz, "arquitectura/pantallas/alcanzabilidad.json");
  let registroDeFunciones: RegistroDeFunciones | null = null;
  let preparadas: Readonly<{
    problemas: string[];
    nuevas: Record<string, unknown>;
    yaEstaban: string[];
  }> = {
    problemas: [],
    nuevas: {},
    yaEstaban: [],
  };
  if ((opciones.funciones ?? []).length > 0) {
    const leido = leerRegistroDeFunciones(archivoDeFunciones);
    if (!leido.ok) return { ok: false, problemas: [leido.problema] };
    registroDeFunciones = leido.valor;
    preparadas = prepararFunciones(opciones, registroDeFunciones, paginaYaExiste, hoy);
  }

  let registroDeAlcanzabilidad: RegistroDeAlcanzabilidad | null = null;
  let huerfanaNueva: { ruta: string; motivo: string; vence: string } | null = null;
  let huerfanaYaEstaba = false;
  if (opciones.ruta !== undefined && paginaYaExiste) {
    const leido = leerRegistroDeAlcanzabilidad(archivoDeAlcanzabilidad);
    if (!leido.ok) return { ok: false, problemas: [leido.problema] };
    registroDeAlcanzabilidad = leido.valor;
    const yaDeclarada =
      registroDeAlcanzabilidad.entradas.some((e) => e.ruta === opciones.ruta) ||
      registroDeAlcanzabilidad.huerfanas.some((h) => h.ruta === opciones.ruta);
    if (yaDeclarada) huerfanaYaEstaba = true;
    else {
      huerfanaNueva = {
        ruta: opciones.ruta,
        motivo: "Pantalla nueva: falta el enlace real desde el menú.",
        vence: sumarDias(hoy, DIAS_MAXIMOS_DE_DEUDA),
      };
    }
  }

  if (preparadas.problemas.length > 0) return { ok: false, problemas: preparadas.problemas };

  // Validado todo: ahora sí se escribe.
  const ficha = contenidoDeLaFicha(opciones, archivosFinal, rutasFinal, hoy);
  mkdirSync(dirname(join(raiz, archivoDeFicha)), { recursive: true });
  writeFileSync(join(raiz, archivoDeFicha), ficha);

  const funcionesRegistradas = Object.keys(preparadas.nuevas);
  if (registroDeFunciones !== null && funcionesRegistradas.length > 0) {
    escribirJson(archivoDeFunciones, {
      funciones: { ...registroDeFunciones.funciones, ...preparadas.nuevas },
    });
  }
  if (registroDeAlcanzabilidad !== null && huerfanaNueva !== null) {
    escribirJson(archivoDeAlcanzabilidad, {
      entradas: registroDeAlcanzabilidad.entradas,
      huerfanas: [...registroDeAlcanzabilidad.huerfanas, huerfanaNueva],
    });
  }

  const sonSoloServidor =
    opciones.ruta !== undefined && !paginaYaExiste && funcionesRegistradas.length > 0;
  const avisos: string[] = [];
  if (opciones.ruta === undefined) {
    avisos.push(
      "No se dio --ruta: no se tocaron funciones.json ni alcanzabilidad.json. Corré el script de nuevo con --ruta (y --funcion si corresponde) cuando la ruta esté decidida, o completá esos registros a mano.",
    );
  } else if (!paginaYaExiste) {
    avisos.push(
      `La ruta ${opciones.ruta} todavía no tiene una página real (ningún page.tsx la resuelve); no se tocó alcanzabilidad.json.${
        funcionesRegistradas.length > 0
          ? " Las funciones quedaron como SOLO_SERVIDOR (deuda con vencimiento)."
          : ""
      } Pasalas a CON_PANTALLA y declará la alcanzabilidad cuando la página exista.`,
    );
  }
  if (huerfanaNueva !== null) {
    avisos.push(
      `Se agregó ${huerfanaNueva.ruta} como huérfana en alcanzabilidad.json (vence ${huerfanaNueva.vence}): subí a mano, a propósito, el TOPE_MAXIMO de test/arquitectura/alcanzabilidad.test.ts en 1. Cuando el menú tenga el enlace real, sacá la entrada y bajá ese tope.`,
    );
  }
  if (huerfanaYaEstaba)
    avisos.push(`${opciones.ruta}: ya estaba declarada en alcanzabilidad.json.`);
  if (preparadas.yaEstaban.length > 0) {
    avisos.push(`Ya estaban registradas, sin cambios: ${preparadas.yaEstaban.join(", ")}.`);
  }
  if (sonSoloServidor) {
    avisos.push(
      "No hace falta tocar arquitectura/deuda/funciones-sin-pantalla.json: una SOLO_SERVIDOR nueva sin `legada: true` no cuenta contra ese presupuesto.",
    );
  }
  avisos.push(
    "Esta ficha nace EN_CONSTRUCCION: completá botones, estados y textos a mano (con su fuente) y el catálogo de textos y el registro de datos correspondientes antes de pasarla a TERMINADA.",
  );

  return {
    ok: true,
    resultado: {
      archivoDeFicha,
      funcionesRegistradas,
      huerfanaAgregada: huerfanaNueva?.ruta ?? null,
      avisos,
    },
  };
}
