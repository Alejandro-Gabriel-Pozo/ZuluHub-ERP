import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import ts from "typescript";

/**
 * Regla «registro de funciones» (reglas de pantallas, regla b; propuesta en `arquitectura/propuestas/regla-de-pantallas-por-que-no-funciono.md`).
 * Todo caso de uso y toda consulta declarados (cada constante exportada `DECLARACIONES…` de `src/`) figura en
 * `arquitectura/pantallas/funciones.json` como:
 *  - `CON_PANTALLA` con la `ruta` de una página que existe (`web:/s/app/caja`, `plataforma:/empresas`), o
 *  - `SOLO_SERVIDOR` con `motivo`, `tramo` (cuándo se construye la pantalla o por qué no hace falta) y `vence` (AAAA-MM-DD, como máximo
 *    90 días desde hoy). Las ya existentes sin pantalla al activarse la regla llevan además `legada: true`: son la deuda, y su cuenta por
 *    área vive en `arquitectura/deuda/funciones-sin-pantalla.json` y solo baja.
 * Lo nuevo sin declarar, una declaración de algo que ya no existe, una ruta inexistente, un vencimiento vencido o pasado de 90 días, y una
 * cuenta de deuda que no coincide o que sube, FALLAN.
 *
 * Límites que NO ve (alarma para errores honestos, no un límite de seguridad): que la `ruta` declarada de verdad llame a la función (lo
 * cubren las reglas de alcanzabilidad y de recorrido); funciones que no se declaran en una constante `DECLARACIONES…` exportada de
 * `src/` (no existen como caso de uso o consulta del sistema); que el `motivo` sea cierto.
 *
 * Es pura salvo `leerFunciones` y `leerPaginas`, que leen el repositorio.
 */

/** Cuántos días hacia adelante puede vencer una declaración `SOLO_SERVIDOR` (mismo plazo de las demás deudas de pantallas). */
const DIAS_MAXIMOS = 90;

export type EntradaDeLaRegla = Readonly<{
  /** Los ids `<área>.<nombre>` de toda función declarada en el código (de `leerFunciones`). */
  funciones: readonly string[];
  /** Lo que el análisis no pudo resolver (de `leerFunciones`): cada uno es una falla. */
  noAnalizables: readonly string[];
  /** Las páginas existentes, `web:/s/app/caja` (de `leerPaginas`). */
  paginas: ReadonlySet<string>;
  /** Las páginas a las que nadie llega (de la regla de alcanzabilidad: sin acceso y sin declarar como entrada ni como huérfana con vencimiento); una `CON_PANTALLA` hacia una de ellas falla. */
  inalcanzables: ReadonlySet<string>;
  /** Contenido de `funciones.json`, sin validar. */
  registro: unknown;
  /** Contenido de `funciones-sin-pantalla.json`, sin validar. */
  presupuesto: unknown;
  /** La suma más alta que se aceptó jamás para el presupuesto: solo se baja. */
  topeMaximo: number;
  /** Hoy en formato `AAAA-MM-DD`, hora de Argentina (UTC-3); se inyecta para poder probar el vencimiento. */
  hoy: string;
}>;

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const CLAVES_DE_CON_PANTALLA = ["estado", "ruta"];
const CLAVES_DE_SOLO_SERVIDOR = ["estado", "motivo", "tramo", "vence", "legada"];

const esObjeto = (valor: unknown): valor is Record<string, unknown> =>
  typeof valor === "object" && valor !== null && !Array.isArray(valor);
const esTexto = (valor: unknown): valor is string =>
  typeof valor === "string" && valor.trim() !== "";
const esFechaReal = (valor: unknown): valor is string =>
  typeof valor === "string" &&
  FECHA.test(valor) &&
  new Date(`${valor}T00:00:00Z`).toISOString().slice(0, 10) === valor;

/** La fecha (AAAA-MM-DD) que queda `dias` días después de otra. */
export function sumarDias(fecha: string, dias: number): string {
  const f = new Date(`${fecha}T00:00:00Z`);
  f.setUTCDate(f.getUTCDate() + dias);
  return f.toISOString().slice(0, 10);
}

/** El área de un archivo de declaraciones: el módulo, o `plataforma`, `composicion` o `grupo`. `undefined` si no es de ninguna. */
export function areaDe(archivo: string): string | undefined {
  const modulo = /^src\/modulos\/([^/]+)\//.exec(archivo);
  if (modulo !== null) return modulo[1];
  if (archivo.startsWith("src/plataforma/")) return "plataforma";
  if (archivo.startsWith("src/composicion/")) return "composicion";
  if (archivo.startsWith("src/consultas-de-grupo/")) return "grupo";
  return undefined;
}

/** Todos los problemas de la regla; vacío = cumple. */
export function evaluarRegistroDeFunciones(entrada: EntradaDeLaRegla): string[] {
  const problemas: string[] = [...entrada.noAnalizables.map((n) => `no analizable: ${n}`)];
  const { funciones, paginas, hoy } = entrada;

  const registro = entrada.registro;
  if (!esObjeto(registro) || !esObjeto(registro["funciones"])) {
    return [
      ...problemas,
      "funciones.json: tiene que ser { funciones: { <área>.<nombre>: {...} } }",
    ];
  }
  for (const clave of Object.keys(registro)) {
    if (clave !== "funciones") problemas.push(`funciones.json: clave desconocida «${clave}»`);
  }
  const declaradas = registro["funciones"];
  const existentes = new Set(funciones);
  const limite = sumarDias(hoy, DIAS_MAXIMOS);
  const legadasPorArea = new Map<string, number>();

  for (const id of funciones) {
    if (!Object.hasOwn(declaradas, id)) {
      problemas.push(
        `${id}: caso de uso o consulta sin declarar; agregalo a arquitectura/pantallas/funciones.json como CON_PANTALLA (ruta) o SOLO_SERVIDOR (motivo, tramo, vence)`,
      );
    }
  }

  for (const [id, fila] of Object.entries(declaradas)) {
    if (!existentes.has(id)) {
      problemas.push(
        `${id}: está declarada pero no existe ningún caso de uso o consulta con ese id; sacala`,
      );
      continue;
    }
    if (!esObjeto(fila)) {
      problemas.push(`${id}: tiene que ser un objeto con «estado»`);
      continue;
    }
    if (fila["estado"] === "CON_PANTALLA") {
      for (const clave of Object.keys(fila)) {
        if (!CLAVES_DE_CON_PANTALLA.includes(clave)) {
          problemas.push(`${id}: clave desconocida «${clave}» en CON_PANTALLA`);
        }
      }
      if (!esTexto(fila["ruta"])) problemas.push(`${id}: CON_PANTALLA sin ruta`);
      else if (!paginas.has(fila["ruta"])) {
        problemas.push(`${id}: la ruta «${fila["ruta"]}» no es una página que exista`);
      } else if (entrada.inalcanzables.has(fila["ruta"])) {
        problemas.push(
          `${id}: la ruta «${fila["ruta"]}» existe pero nadie llega a ella (sin menú ni enlace)`,
        );
      }
    } else if (fila["estado"] === "SOLO_SERVIDOR") {
      for (const clave of Object.keys(fila)) {
        if (!CLAVES_DE_SOLO_SERVIDOR.includes(clave)) {
          problemas.push(`${id}: clave desconocida «${clave}» en SOLO_SERVIDOR`);
        }
      }
      if (!esTexto(fila["motivo"])) problemas.push(`${id}: SOLO_SERVIDOR sin motivo`);
      if (!esTexto(fila["tramo"])) problemas.push(`${id}: SOLO_SERVIDOR sin tramo previsto`);
      if (!esFechaReal(fila["vence"])) {
        problemas.push(`${id}: SOLO_SERVIDOR sin vence (AAAA-MM-DD)`);
      } else if (fila["vence"] < hoy) {
        problemas.push(`${id}: la declaración venció el ${fila["vence"]} (hoy es ${hoy})`);
      } else if (fila["vence"] > limite) {
        problemas.push(
          `${id}: vence el ${fila["vence"]}, más de ${DIAS_MAXIMOS} días después de hoy (${hoy})`,
        );
      }
      if (Object.hasOwn(fila, "legada") && fila["legada"] !== true) {
        problemas.push(`${id}: «legada» es true o no está`);
      }
      if (fila["legada"] === true) {
        const area = id.slice(0, id.indexOf("."));
        legadasPorArea.set(area, (legadasPorArea.get(area) ?? 0) + 1);
      }
    } else {
      problemas.push(`${id}: estado «${String(fila["estado"])}»; es CON_PANTALLA o SOLO_SERVIDOR`);
    }
  }

  // El presupuesto de lo existente sin pantalla: la cuenta por área es exacta, y la suma no pasa del máximo histórico.
  const presupuesto = entrada.presupuesto;
  if (!esObjeto(presupuesto)) {
    problemas.push("funciones-sin-pantalla.json: tiene que ser { <área>: { legadas: entero } }");
    return problemas;
  }
  let suma = 0;
  for (const [area, cuenta] of Object.entries(presupuesto)) {
    const valor =
      esObjeto(cuenta) && Object.keys(cuenta).length === 1 ? cuenta["legadas"] : undefined;
    if (typeof valor !== "number" || !Number.isInteger(valor) || valor < 1) {
      problemas.push(
        `funciones-sin-pantalla.json: «${area}» tiene que ser { legadas: entero desde 1 }`,
      );
      continue;
    }
    suma += valor;
    const real = legadasPorArea.get(area) ?? 0;
    if (real !== valor) {
      problemas.push(
        `funciones-sin-pantalla.json: «${area}» dice ${valor} y hay ${real} legadas; el presupuesto es exacto y solo baja`,
      );
    }
  }
  for (const [area, real] of legadasPorArea) {
    if (!Object.hasOwn(presupuesto, area)) {
      problemas.push(
        `funciones-sin-pantalla.json: «${area}» tiene ${real} legadas y no figura; el presupuesto no admite entradas nuevas`,
      );
    }
  }
  if (suma > entrada.topeMaximo) {
    problemas.push(
      `funciones-sin-pantalla.json: la suma (${suma}) sube por encima de ${entrada.topeMaximo}; solo baja`,
    );
  }
  return problemas;
}

const EXPORTA_DECLARACIONES = /export\s+const\s+DECLARACIONES\w*/;

/** Los archivos de `src/` (sin pruebas) que exportan una constante `DECLARACIONES…`, relativos a la raíz. */
function archivosDeDeclaraciones(raiz: string): string[] {
  const salida: string[] = [];
  const recorrer = (carpeta: string): void => {
    for (const entrada of readdirSync(carpeta, { withFileTypes: true })) {
      const ruta = join(carpeta, entrada.name);
      if (entrada.isDirectory()) recorrer(ruta);
      else if (/\.ts$/.test(entrada.name) && !/\.test\.ts$/.test(entrada.name)) {
        if (EXPORTA_DECLARACIONES.test(readFileSync(ruta, "utf8"))) {
          salida.push(relative(raiz, ruta).split(sep).join("/"));
        }
      }
    }
  };
  recorrer(join(raiz, "src"));
  return salida.sort();
}

/** Los nombres de las constantes `DECLARACIONES…` exportadas por un código fuente. */
export function constantesExportadas(archivo: string, codigo: string): string[] {
  const fuente = ts.createSourceFile(archivo, codigo, ts.ScriptTarget.Latest, true);
  const nombres: string[] = [];
  for (const nodo of fuente.statements) {
    if (!ts.isVariableStatement(nodo)) continue;
    if (!nodo.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)) continue;
    for (const d of nodo.declarationList.declarations) {
      if (ts.isIdentifier(d.name) && d.name.text.startsWith("DECLARACIONES")) {
        nombres.push(d.name.text);
      }
    }
  }
  return nombres;
}

/**
 * Los ids `<área>.<nombre>` de todo lo declarado, y lo que no se pudo resolver. Importa cada archivo (las declaraciones son datos) para ver
 * las claves reales aunque el objeto se arme con `...otra`.
 */
export async function leerFunciones(
  raiz: string,
): Promise<{ funciones: string[]; noAnalizables: string[] }> {
  const ids = new Map<string, string>();
  const noAnalizables: string[] = [];
  for (const archivo of archivosDeDeclaraciones(raiz)) {
    const area = areaDe(archivo);
    if (area === undefined) {
      noAnalizables.push(`${archivo}: declara casos de uso o consultas fuera de un área conocida`);
      continue;
    }
    const nombres = constantesExportadas(archivo, readFileSync(join(raiz, archivo), "utf8"));
    const cargado = (await import(join(raiz, archivo))) as Record<string, unknown>;
    for (const nombre of nombres) {
      const valor = cargado[nombre];
      if (!esObjeto(valor)) {
        noAnalizables.push(`${archivo}: ${nombre} no es un objeto de declaraciones`);
        continue;
      }
      for (const clave of Object.keys(valor)) {
        // Un mismo id en dos archivos es una reexportación con `...otra` (compras, plataforma): cuenta una vez.
        const id = `${area}.${clave}`;
        ids.set(id, archivo);
      }
    }
  }
  return { funciones: [...ids.keys()].sort(), noAnalizables };
}

/** La ruta de una página (`apps/web/app/s/app/(operacion)/caja/page.tsx` → `web:/s/app/caja`), sin grupos de rutas. */
export function rutaDePagina(archivo: string): string | undefined {
  const partes = /^apps\/(web|plataforma)\/app\/(.*)$/.exec(archivo);
  if (partes === null) return undefined;
  const [, app, resto] = partes;
  if (resto === undefined || !/(^|\/)page\.tsx$/.test(resto)) return undefined;
  const segmentos = resto
    .split("/")
    .slice(0, -1)
    .filter((s) => !/^\(.*\)$/.test(s));
  return `${app}:/${segmentos.join("/")}`;
}

/** Todas las páginas de `apps/web` y `apps/plataforma`. */
export function leerPaginas(raiz: string): Set<string> {
  const paginas = new Set<string>();
  const recorrer = (carpeta: string): void => {
    for (const entrada of readdirSync(carpeta, { withFileTypes: true })) {
      const ruta = join(carpeta, entrada.name);
      if (entrada.isDirectory()) {
        if (entrada.name !== "node_modules" && entrada.name !== ".next") recorrer(ruta);
      } else {
        const pagina = rutaDePagina(relative(raiz, ruta).split(sep).join("/"));
        if (pagina !== undefined) paginas.add(pagina);
      }
    }
  };
  for (const app of ["web", "plataforma"]) recorrer(join(raiz, "apps", app, "app"));
  return paginas;
}
