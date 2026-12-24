import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import ts from "typescript";

/**
 * Regla «alcanzabilidad» (reglas de pantallas, regla a; propuesta en `arquitectura/propuestas/regla-de-pantallas-por-que-no-funciono.md`).
 * Toda página de `apps/web` y `apps/plataforma` tiene acceso: una fila de menú o un enlace (`href`, `redirect`, ruta armada por un helper)
 * desde otro archivo del código de las aplicaciones o de la composición; o figura en `arquitectura/pantallas/alcanzabilidad.json` como
 *  - `entradas`: páginas a las que se llega desde afuera de la aplicación (raíz, ingreso, carta pública), con su motivo; o
 *  - `huerfanas`: deuda (las que hoy nadie enlaza), con `motivo` y `vence` (AAAA-MM-DD, como máximo 90 días desde hoy), que solo baja.
 * Una página nueva sin acceso, una entrada o huérfana que ya tiene acceso (se saca), una que ya no existe, una vencida o pasada de 90 días,
 * y una cuenta de huérfanas por encima del máximo histórico FALLAN.
 *
 * Cómo se lee el acceso (con el árbol de sintaxis, nunca de comentarios): cada literal o plantilla de texto que empieza con `/` en el código
 * no-test de `apps/` y de `src/composicion` y `src/capacidades` es una dirección; las constantes de texto (`RUTA_DE_LA_CAJA`,
 * `RUTAS_DE_CUENTA.roles`) se resuelven dentro de plantillas, y lo no resoluble vale «cualquier cosa» (`/caja/${id}` → `/caja/*`). Una
 * dirección que vive en una constante solo cuenta si esa constante se usa (directa o por otra constante que se usa) desde código: una ruta
 * declarada y nunca usada NO es un enlace. Un enlace al mismo archivo de la página no cuenta.
 * La tabla de «Volver» (`TABLAS_QUE_NO_ENLAZAN`) tampoco: nombra TODAS las pantallas, y si contara ninguna quedaría sin acceso.
 *
 * Límites que NO ve (alarma para errores honestos, no un límite de seguridad): que el enlace esté a la vista para quien tiene permiso
 * (el servidor decide); un enlace armado con partes que no son literales ni constantes (`ruta + sufijo` calculado: vale «cualquier cosa»
 * solo dentro de una plantilla); dos constantes con el mismo nombre en archivos distintos (se toman juntas); direcciones escritas en
 * archivos fuera de los listados (p. ej. un correo); que la página sea la que el usuario espera.
 *
 * Es pura salvo `leerCodigoDeEnlaces` y `leerPaginasConArchivo`, que leen el repositorio.
 */

const DIAS_MAXIMOS = 90;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;

export type Pagina = Readonly<{
  /** `web:/s/app/caja`: aplicación y ruta de archivos, sin grupos de rutas (la que usa el registro de funciones). */
  id: string;
  /** La dirección pública con la que se la enlaza (`/caja`) o `undefined` si la superficie no es enlazable por texto. */
  direccion: string | undefined;
  /** Archivo de la página, relativo a la raíz. */
  archivo: string;
}>;

export type EntradaDeLaRegla = Readonly<{
  paginas: readonly Pagina[];
  /** Las direcciones que hay en el código (de `direccionesDeEnlaces`), cada una con el archivo donde está. */
  enlaces: readonly Enlace[];
  /** Contenido de `alcanzabilidad.json`, sin validar. */
  registro: unknown;
  /** La cuenta más alta de huérfanas que se aceptó jamás: solo se baja. */
  topeMaximo: number;
  /** Hoy en formato `AAAA-MM-DD`, hora de Argentina (UTC-3). */
  hoy: string;
}>;

export type Enlace = Readonly<{
  app: "web" | "plataforma";
  archivo: string;
  segmentos: string[];
  alFinal: boolean;
}>;

const esObjeto = (valor: unknown): valor is Record<string, unknown> =>
  typeof valor === "object" && valor !== null && !Array.isArray(valor);
const esTexto = (valor: unknown): valor is string =>
  typeof valor === "string" && valor.trim() !== "";
const esFechaReal = (valor: unknown): valor is string =>
  typeof valor === "string" &&
  FECHA.test(valor) &&
  new Date(`${valor}T00:00:00Z`).toISOString().slice(0, 10) === valor;

function sumarDias(fecha: string, dias: number): string {
  const f = new Date(`${fecha}T00:00:00Z`);
  f.setUTCDate(f.getUTCDate() + dias);
  return f.toISOString().slice(0, 10);
}

/** ¿El enlace (segmentos con `*` por «cualquier cosa») lleva a la dirección de una página (con `*` por segmento dinámico)? */
export function enlazaA(
  enlace: readonly string[],
  pagina: readonly string[],
  alFinal = false,
): boolean {
  const casa = (a: string, b: string) =>
    a === "*" || b === "*" || a === b || a.includes("*") || b.includes("*");
  if (alFinal) {
    // Un prefijo desconocido: tiene que haber al menos un segmento fijo y coincidir con el final de la página.
    if (enlace.length === 0 || enlace.every((s) => s === "*")) return false;
    if (enlace.length > pagina.length) return false;
    const cola = pagina.slice(pagina.length - enlace.length);
    return enlace.every((s, i) => casa(s, cola[i] ?? ""));
  }
  if (enlace.length !== pagina.length) return false;
  return enlace.every((s, i) => casa(s, pagina[i] ?? ""));
}

/** ¿Alguna dirección del código (de un archivo que no es la página) lleva a esta página? */
export function tieneAcceso(pagina: Pagina, enlaces: readonly Enlace[]): boolean {
  if (pagina.direccion === undefined) return false;
  const app = pagina.id.startsWith("plataforma:") ? "plataforma" : "web";
  const objetivo = segmentosDe(pagina.direccion).map((s) => (/^\[.*\]$/.test(s) ? "*" : s));
  return enlaces.some(
    (e) =>
      e.app === app && e.archivo !== pagina.archivo && enlazaA(e.segmentos, objetivo, e.alFinal),
  );
}

const segmentosDe = (direccion: string): string[] => direccion.split("/").filter((s) => s !== "");

/** Todos los problemas de la regla; vacío = cumple. */
export function evaluarAlcanzabilidad(entrada: EntradaDeLaRegla): string[] {
  const problemas: string[] = [];
  const registro = entrada.registro;
  if (
    !esObjeto(registro) ||
    !Array.isArray(registro["entradas"]) ||
    !Array.isArray(registro["huerfanas"])
  ) {
    return ["alcanzabilidad.json: tiene que ser { entradas: [...], huerfanas: [...] }"];
  }
  for (const clave of Object.keys(registro)) {
    if (clave !== "entradas" && clave !== "huerfanas") {
      problemas.push(`alcanzabilidad.json: clave desconocida «${clave}»`);
    }
  }
  const porId = new Map(entrada.paginas.map((p) => [p.id, p]));
  const declaradas = new Set<string>();
  const limite = sumarDias(entrada.hoy, DIAS_MAXIMOS);

  const leer = (lista: unknown[], tipo: "entradas" | "huerfanas"): void => {
    const claves = tipo === "entradas" ? ["ruta", "motivo"] : ["ruta", "motivo", "vence"];
    for (const [indice, fila] of lista.entries()) {
      const donde = `${tipo} #${indice + 1}`;
      if (!esObjeto(fila)) {
        problemas.push(`${donde}: tiene que ser un objeto { ${claves.join(", ")} }`);
        continue;
      }
      const ruta = esTexto(fila["ruta"]) ? fila["ruta"] : undefined;
      const nombre = ruta ?? donde;
      for (const clave of Object.keys(fila)) {
        if (!claves.includes(clave)) problemas.push(`${nombre}: clave desconocida «${clave}»`);
      }
      if (ruta === undefined) problemas.push(`${donde}: falta ruta`);
      if (!esTexto(fila["motivo"])) problemas.push(`${nombre}: falta motivo`);
      if (tipo === "huerfanas") {
        if (!esFechaReal(fila["vence"])) problemas.push(`${nombre}: falta vence (AAAA-MM-DD)`);
        else if (fila["vence"] < entrada.hoy) {
          problemas.push(`${nombre}: la deuda venció el ${fila["vence"]} (hoy es ${entrada.hoy})`);
        } else if (fila["vence"] > limite) {
          problemas.push(
            `${nombre}: vence el ${fila["vence"]}, más de ${DIAS_MAXIMOS} días después de hoy (${entrada.hoy})`,
          );
        }
      }
      if (ruta === undefined) continue;
      if (declaradas.has(ruta)) problemas.push(`${ruta}: está repetida en el registro`);
      declaradas.add(ruta);
      const pagina = porId.get(ruta);
      if (pagina === undefined) {
        problemas.push(`${ruta}: figura en ${tipo} pero esa página no existe; sacala`);
      } else if (tipo === "huerfanas" && tieneAcceso(pagina, entrada.enlaces)) {
        problemas.push(
          `${ruta}: ya tiene acceso (un enlace o una fila de menú); sacala de las huérfanas y bajá el tope`,
        );
      }
    }
  };
  leer(registro["entradas"], "entradas");
  leer(registro["huerfanas"], "huerfanas");

  for (const pagina of entrada.paginas) {
    if (declaradas.has(pagina.id)) continue;
    if (!tieneAcceso(pagina, entrada.enlaces)) {
      problemas.push(
        `${pagina.id}: página sin acceso (ni fila de menú ni enlace desde otra pantalla); enlazala, o declarala en alcanzabilidad.json (entrada con motivo, o huérfana con vence)`,
      );
    }
  }

  const huerfanas = registro["huerfanas"].length;
  if (huerfanas > entrada.topeMaximo) {
    problemas.push(
      `hay ${huerfanas} huérfanas y el máximo aceptado es ${entrada.topeMaximo}; el total solo baja`,
    );
  }
  return problemas;
}

// ------------------------------------------------------------------------------------------------------------------------------------
// Lectura del código

type Valor = string | { [clave: string]: Valor };

function recorrerArchivos(
  carpeta: string,
  aceptar: (nombre: string) => boolean,
  salida: string[],
): void {
  for (const e of readdirSync(carpeta, { withFileTypes: true })) {
    const ruta = join(carpeta, e.name);
    if (e.isDirectory()) {
      if (e.name !== "node_modules" && e.name !== ".next") recorrerArchivos(ruta, aceptar, salida);
    } else if (aceptar(e.name)) salida.push(ruta);
  }
}

const esCodigo = (nombre: string): boolean =>
  /\.(ts|tsx)$/.test(nombre) &&
  !/\.(test|recorrido)\.(ts|tsx)$/.test(nombre) &&
  !nombre.endsWith(".d.ts");

/** La ruta de una página sin grupos de rutas, y la dirección pública (la superficie `app` de la web y la consola de plataforma). */
export function describirPagina(archivo: string): Pagina | undefined {
  const m = /^apps\/(web|plataforma)\/app\/(.*)$/.exec(archivo);
  if (m === null || m[2] === undefined || !/(^|\/)page\.tsx$/.test(m[2])) return undefined;
  const app = m[1];
  const segmentos = m[2]
    .split("/")
    .slice(0, -1)
    .filter((s) => !/^\(.*\)$/.test(s));
  const id = `${app}:/${segmentos.join("/")}`;
  let publicos: string[] | undefined = segmentos;
  if (app === "web") {
    // `/s/<superficie>` es el prefijo interno: solo la superficie `app` se enlaza por su dirección pública.
    publicos = segmentos[0] === "s" && segmentos[1] === "app" ? segmentos.slice(2) : undefined;
  }
  return { id, direccion: publicos === undefined ? undefined : `/${publicos.join("/")}`, archivo };
}

export function leerPaginasConArchivo(raiz: string): Pagina[] {
  const archivos: string[] = [];
  for (const app of ["web", "plataforma"]) {
    recorrerArchivos(join(raiz, "apps", app, "app"), (n) => n === "page.tsx", archivos);
  }
  return archivos
    .map((a) => describirPagina(relative(raiz, a).split(sep).join("/")))
    .filter((p): p is Pagina => p !== undefined)
    .sort((a, b) => (a.id < b.id ? -1 : 1));
}

type Fuente = { archivo: string; codigo: string };

/** Los archivos de código no-test desde donde se enlaza: las aplicaciones, la composición y las capacidades. */
export function leerCodigoDeEnlaces(raiz: string): Fuente[] {
  const archivos: string[] = [];
  for (const carpeta of ["apps/web", "apps/plataforma", "src/composicion", "src/capacidades"]) {
    recorrerArchivos(join(raiz, carpeta), esCodigo, archivos);
  }
  return archivos
    .map((a) => ({
      archivo: relative(raiz, a).split(sep).join("/"),
      codigo: readFileSync(a, "utf8"),
    }))
    .sort((a, b) => (a.archivo < b.archivo ? -1 : 1));
}

/** Archivos que nombran pantallas sin llevar a ellas. Lista exacta: sumar uno afloja la regla. */
export const TABLAS_QUE_NO_ENLAZAN: readonly string[] = ["apps/web/ui/navegacion/volver.ts"];

const desenvolver = (nodo: ts.Expression): ts.Expression => {
  let actual = nodo;
  while (
    ts.isAsExpression(actual) ||
    ts.isSatisfiesExpression(actual) ||
    ts.isParenthesizedExpression(actual) ||
    ts.isNonNullExpression(actual) ||
    (ts.isCallExpression(actual) &&
      ts.isPropertyAccessExpression(actual.expression) &&
      actual.expression.getText() === "Object.freeze" &&
      actual.arguments[0] !== undefined)
  ) {
    actual = ts.isCallExpression(actual)
      ? (actual.arguments[0] as ts.Expression)
      : actual.expression;
  }
  return actual;
};

/**
 * Llamadas que mencionan una dirección sin ser un enlace: `revalidatePath` (refresca, no lleva a ningún lado) y `redirect` desde un archivo
 * que no es una página ni un diseño (la acción que, al guardar, vuelve a la misma pantalla). Su contenido no cuenta como acceso.
 */
const noEsEnlace = (n: ts.Node, archivo: string): boolean => {
  if (!ts.isCallExpression(n) || !ts.isIdentifier(n.expression)) return false;
  const nombre = n.expression.text;
  if (nombre === "revalidatePath" || nombre === "revalidateTag") return true;
  return (
    (nombre === "redirect" || nombre === "permanentRedirect") &&
    !/\/(page|layout)\.tsx$/.test(archivo)
  );
};

/** Hay función, componente o JSX adentro: el nodo es código, no un dato. */
const esCodigoEjecutable = (nodo: ts.Node): boolean => {
  let hay = false;
  const ver = (n: ts.Node): void => {
    if (hay) return;
    if (
      ts.isArrowFunction(n) ||
      ts.isFunctionExpression(n) ||
      ts.isClassExpression(n) ||
      ts.isJsxElement(n) ||
      ts.isJsxSelfClosingElement(n) ||
      ts.isJsxFragment(n)
    ) {
      hay = true;
      return;
    }
    ts.forEachChild(n, ver);
  };
  ver(nodo);
  return hay;
};

/**
 * Las direcciones (segmentos) que hay en un conjunto de archivos. Una dirección dentro de una constante de datos solo cuenta si la
 * constante se usa desde código, directo o a través de otra constante de datos que se usa.
 */
export function direccionesDeEnlaces(
  fuentes: readonly Fuente[],
  /** Archivos donde una referencia a una constante de texto (`ir(RUTA)`) también es una dirección, no solo dentro de una plantilla. */
  conReferencias: (archivo: string) => boolean = () => false,
): Enlace[] {
  type Constante = {
    nombre: string;
    archivo: string;
    inicial: ts.Expression;
    usa: Set<string>;
    valor?: Valor;
  };
  const constantes: Constante[] = [];
  const raices = new Set<string>(); // nombres usados desde código ejecutable o fuera de una constante de datos
  const parseados = fuentes.map((f) => ({
    ...f,
    sf: ts.createSourceFile(
      f.archivo,
      f.codigo,
      ts.ScriptTarget.Latest,
      true,
      f.archivo.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
    ),
  }));

  const identificadoresDe = (nodo: ts.Node, destino: Set<string>): void => {
    const ver = (n: ts.Node): void => {
      if (ts.isIdentifier(n)) destino.add(n.text);
      ts.forEachChild(n, ver);
    };
    ver(nodo);
  };

  const datos = new Set<ts.Node>();
  for (const { archivo, sf } of parseados) {
    for (const nodo of sf.statements) {
      if (!ts.isVariableStatement(nodo)) continue;
      for (const d of nodo.declarationList.declarations) {
        if (!ts.isIdentifier(d.name) || d.initializer === undefined) continue;
        if (esCodigoEjecutable(d.initializer)) continue;
        const usa = new Set<string>();
        identificadoresDe(d.initializer, usa);
        constantes.push({ nombre: d.name.text, archivo, inicial: d.initializer, usa });
        datos.add(d);
      }
    }
  }
  // Identificadores usados desde cualquier nodo que no sea una constante de datos.
  for (const { archivo, sf } of parseados) {
    const ver = (n: ts.Node): void => {
      if (datos.has(n) || noEsEnlace(n, archivo)) return;
      if (ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) return;
      if (ts.isIdentifier(n)) raices.add(n.text);
      ts.forEachChild(n, ver);
    };
    ver(sf);
  }
  const vivas = new Set<string>(raices);
  for (let cambio = true; cambio;) {
    cambio = false;
    for (const c of constantes) {
      if (!vivas.has(c.nombre)) continue;
      for (const u of c.usa) {
        if (!vivas.has(u)) {
          vivas.add(u);
          cambio = true;
        }
      }
    }
  }

  // Resolución de constantes de texto (con iteración, para las que dependen de otras).
  const valores = new Map<string, Valor>();
  const evaluar = (nodo0: ts.Expression): Valor | undefined => {
    const nodo = desenvolver(nodo0);
    if (ts.isStringLiteral(nodo) || ts.isNoSubstitutionTemplateLiteral(nodo)) return nodo.text;
    if (ts.isTemplateExpression(nodo)) {
      let texto = nodo.head.text;
      for (const parte of nodo.templateSpans) {
        const v = evaluar(parte.expression);
        texto += typeof v === "string" ? v : "*";
        texto += parte.literal.text;
      }
      return texto;
    }
    if (ts.isBinaryExpression(nodo) && nodo.operatorToken.kind === ts.SyntaxKind.PlusToken) {
      const a = evaluar(nodo.left);
      const b = evaluar(nodo.right);
      return typeof a === "string" && typeof b === "string" ? a + b : undefined;
    }
    if (ts.isIdentifier(nodo)) return valores.get(nodo.text);
    if (ts.isPropertyAccessExpression(nodo)) {
      const base = evaluar(nodo.expression);
      if (typeof base === "object") return base[nodo.name.text];
      return undefined;
    }
    if (ts.isObjectLiteralExpression(nodo)) {
      const objeto: { [clave: string]: Valor } = {};
      for (const p of nodo.properties) {
        if (!ts.isPropertyAssignment(p)) continue;
        const nombre =
          ts.isIdentifier(p.name) || ts.isStringLiteral(p.name) ? p.name.text : undefined;
        if (nombre === undefined) continue;
        const v = evaluar(p.initializer);
        if (v !== undefined) objeto[nombre] = v;
      }
      return objeto;
    }
    return undefined;
  };
  for (let i = 0; i < 4; i++) {
    for (const c of constantes) {
      const v = evaluar(c.inicial);
      if (v !== undefined) {
        c.valor = v;
        valores.set(c.nombre, v);
      }
    }
  }

  // Las direcciones: toda cadena o plantilla que empieza con `/` (o con un prefijo desconocido seguido de `/`).
  const salida: Enlace[] = [];
  const agregar = (texto: string, archivo: string): void => {
    const limpio = (texto.split(/[?#]/)[0] ?? "").trim();
    const alFinal = limpio.startsWith("*/");
    if (!limpio.startsWith("/") && !alFinal) return;
    if (limpio.startsWith("//")) return;
    const segmentos = limpio.split("/").filter((s, i) => s !== "" || i < 0);
    const finales = alFinal ? segmentos.slice(1) : segmentos;
    if (finales.length === 0) return;
    if (
      !/^[\w*\-.[\]]+$/.test(finales.join("")) &&
      finales.some((s) => !/^[A-Za-z0-9_*\-.[\]ñáéíóú]+$/.test(s))
    )
      return;
    const app = archivo.startsWith("apps/plataforma/") ? "plataforma" : "web";
    salida.push({ app, archivo, segmentos: finales, alFinal });
    if (app === "web" && archivo.startsWith("src/"))
      salida.push({ app: "plataforma", archivo, segmentos: finales, alFinal });
  };
  for (const { archivo, sf } of parseados) {
    if (TABLAS_QUE_NO_ENLAZAN.includes(archivo)) continue;
    const ver = (n: ts.Node, adentroDeDatoMuerto: boolean): void => {
      let muerto = adentroDeDatoMuerto;
      if (
        ts.isVariableDeclaration(n) &&
        datos.has(n) &&
        ts.isIdentifier(n.name) &&
        !vivas.has(n.name.text)
      )
        muerto = true;
      if (ts.isImportDeclaration(n) || ts.isExportDeclaration(n) || noEsEnlace(n, archivo)) return;
      if (!muerto) {
        if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n))
          agregar(n.text, archivo);
        else if (
          conReferencias(archivo) &&
          (ts.isIdentifier(n) || ts.isPropertyAccessExpression(n)) &&
          !(
            ts.isPropertyAccessExpression(n.parent) &&
            n.parent.expression === n &&
            ts.isPropertyAccessExpression(n)
          ) &&
          !(ts.isVariableDeclaration(n.parent) && n.parent.name === n)
        ) {
          const v = evaluar(n);
          if (typeof v === "string") agregar(v, archivo);
        } else if (ts.isTemplateExpression(n)) {
          const v = evaluar(n);
          if (typeof v === "string") agregar(v, archivo);
        }
      }
      ts.forEachChild(n, (h) => ver(h, muerto));
    };
    ver(sf, false);
  }
  return salida;
}
