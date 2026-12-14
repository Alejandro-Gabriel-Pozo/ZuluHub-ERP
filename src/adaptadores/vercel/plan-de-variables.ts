import { randomBytes } from "node:crypto";

/**
 * Lo puro de «cargar las variables en Vercel» (`migrar-base --preparar-roles --vercel`): a qué proyecto
 * y destino se escribe, qué variables sobran, cuáles hay que escribir y qué pasos hacen falta para que
 * el destino quede EXACTAMENTE como la aplicación lo exige. Sin red ni archivos: se prueba y se muta
 * sin nada alrededor.
 *
 * Las reglas que no se negocian:
 * - Solo se toca el destino pedido. Una variable de Vercel puede valer para varios destinos a la vez
 *   (`target: ["production", "preview"]`); borrarla entera para limpiar uno vaciaría el otro, así que
 *   en ese caso se le QUITA el destino y se conserva para los demás.
 * - Lo que se escribe es siempre `sensitive` y para un único destino. Una variable existente que
 *   choca (compartida con otro destino, no sensible, o atada a una rama) se libera antes de escribir:
 *   no se confía en cómo resuelve Vercel un `upsert` sobre una variable de otra forma.
 */

/** No son secretos: identifican el proyecto `pedernal-erp` y el equipo donde vive. */
export const PROYECTO_DE_VERCEL = "prj_BZ5e86RcBcfYCAzSW2vVbPpkj7jG";
export const EQUIPO_DE_VERCEL = "alepozod";
/** El proyecto de Vercel de la consola de plataforma (`pedernal-plataforma`, mismo equipo). */
export const PROYECTO_DE_VERCEL_DE_LA_CONSOLA = "prj_g74KJiMT3BPQZrtABltcHJQAaUIk";

/** El NOMBRE de la variable de entorno de la terminal con el token de la API de Vercel. */
export const VARIABLE_DEL_TOKEN = "PEDERNAL_VERCEL_TOKEN";

const SIN_TOKEN =
  `falta la variable ${VARIABLE_DEL_TOKEN}: es el token con el que este comando escribe en Vercel. ` +
  `Para crearlo: entrá a vercel.com, abrí Settings de tu cuenta > Tokens, creá uno con alcance limitado ` +
  `al equipo «${EQUIPO_DE_VERCEL}» y vencimiento corto, y ponelo en esa variable de entorno de la terminal ` +
  "(no lo pegues en ningún archivo ni en un chat).";

/**
 * El token de la API de Vercel de un entorno, o el texto del problema. Una sola definición para los dos comandos que
 * escriben en Vercel (`migrar-base --vercel` y `cargar-entorno`): que no falte y que no traiga espacios ni letras raras
 * (un token pegado con un salto de línea se rechaza en Vercel con un error que no dice por qué).
 */
export function leerTokenDeVercel(
  entorno: Readonly<Record<string, string | undefined>>,
  variable: string = VARIABLE_DEL_TOKEN,
): Readonly<{ token: string }> | Readonly<{ problema: string }> {
  const token = entorno[variable]?.trim();
  if (token === undefined || token === "") {
    return {
      problema: variable === VARIABLE_DEL_TOKEN ? SIN_TOKEN : `falta la variable ${variable}.`,
    };
  }
  if (!/^[\x21-\x7e]+$/.test(token)) {
    return {
      problema: `${variable} tiene espacios, saltos de línea o letras raras: copialo de nuevo.`,
    };
  }
  return { token };
}

/**
 * El token de Vercel de la consola de un CLIENTE (`cargar-entorno-consola-de-cliente.yml` y `desplegar-cliente.yml` con superficie `consola`): vive en el Environment del cliente,
 * con alcance SOLO al proyecto de esa consola y vencimiento corto. Es otro secreto que el de la web del cliente (`PEDERNAL_VERCEL_TOKEN`): revocar uno no toca el otro.
 */
export const VARIABLE_DEL_TOKEN_DE_LA_CONSOLA = "PEDERNAL_VERCEL_TOKEN_CONSOLA";

/**
 * El nombre de la variable con la cadena DIRECTA (de dueño) de la base. Vive en la terminal del dueño
 * y NUNCA debe existir en Vercel: se borra del destino si el dueño la dejó ahí.
 */
export const NOMBRE_DE_LA_CADENA_DE_DUENO = "PEDERNAL_DB_MIGRACIONES";

export const DESTINOS = ["preview", "production"] as const;
export type Destino = (typeof DESTINOS)[number];

/** `preview` o `production`, tal cual (en minúscula); cualquier otra cosa no es un destino. */
export function leerDestino(texto: string | undefined): Destino | null {
  return DESTINOS.find((destino) => destino === texto) ?? null;
}

/**
 * Los proyectos de Vercel de los clientes con base propia (extra de plan; dueño, 25/11/2026): una lista CERRADA, hoy de UN cliente. Código del
 * cliente (`cliente-<codigo>`, el MISMO de su ambiente en `migrar.yml` y `cargar-entorno.yml`) → id de su proyecto de Vercel (no es un
 * secreto). Sumar un cliente es una línea acá, otra en cada workflow y la prueba que las compara.
 * Previene: cargar las variables de un cliente en `pedernal-erp` (o al revés) por un texto libre o un error de tipeo: un código que no está
 * acá no resuelve a ningún proyecto (falla cerrado) y un id repetido o igual al de la web o la consola tampoco.
 */
export const PROYECTOS_DE_VERCEL_DE_CLIENTES: Readonly<Record<string, string>> = {
  // Hoteles del Neuquén (`pedernal-hdn`, sin conectar a Git). NUNCA el `hdn` viejo de Motor2.
  "cliente-hdn": "prj_7FCPV72lnTupGoEB6gDka1ZQIfOg",
};

// Los largos del código y del id se arman con nombres propios (no son los de ninguna primitiva de datos: son de este comando).
const LARGO_DEL_CODIGO = { desde: 3, hasta: 30 } as const;
const LARGO_DEL_ID = { desde: 20, hasta: 40 } as const;
export const CODIGO_DE_CLIENTE = new RegExp(
  `^cliente-[a-z0-9-]{${LARGO_DEL_CODIGO.desde},${LARGO_DEL_CODIGO.hasta}}$`,
);
const ID_DE_PROYECTO_DE_VERCEL = new RegExp(
  `^prj_[A-Za-z0-9]{${LARGO_DEL_ID.desde},${LARGO_DEL_ID.hasta}}$`,
);

/** A qué proyecto y a qué destino de Vercel se escribe un pedido `--vercel <texto>`. */
export type PedidoDeVercel = Readonly<{
  /** Lo que se escribió: `preview`, `production` o `cliente-<codigo>`. */
  texto: string;
  destino: Destino;
  /** El id del proyecto de Vercel donde se escribe. */
  proyecto: string;
  /** Cómo se nombra el proyecto en los mensajes. */
  etiqueta: string;
}>;

/**
 * `preview` y `production` van al proyecto `pedernal-erp`; `cliente-<codigo>` va al proyecto de ESE cliente (siempre en su destino
 * `production`: es su instalación) y solo si está en la lista cerrada. Cualquier otra cosa, `null`.
 */
export function leerPedidoDeVercel(
  texto: string | undefined,
  clientes: Readonly<Record<string, string>> = PROYECTOS_DE_VERCEL_DE_CLIENTES,
): PedidoDeVercel | null {
  const destino = leerDestino(texto);
  if (destino !== null) {
    return { texto: destino, destino, proyecto: PROYECTO_DE_VERCEL, etiqueta: "pedernal-erp" };
  }
  // La lista se recorre (no se indexa): solo cuenta una clave PROPIA de la lista, nunca un nombre heredado de Object.
  const hallado = Object.entries(clientes).find(([codigo]) => codigo === texto);
  if (hallado === undefined) return null;
  const [codigo, proyecto] = hallado;
  if (
    !CODIGO_DE_CLIENTE.test(codigo) ||
    !ID_DE_PROYECTO_DE_VERCEL.test(proyecto) ||
    proyecto === PROYECTO_DE_VERCEL ||
    proyecto === PROYECTO_DE_VERCEL_DE_LA_CONSOLA ||
    Object.values(clientes).filter((id) => id === proyecto).length !== 1
  ) {
    return null;
  }
  return { texto: codigo, destino: "production", proyecto, etiqueta: codigo };
}

/** El dominio de Pedernal del que cuelgan las consolas de plataforma de los clientes (nunca el dominio del cliente: HDN-1 §3). */
export const DOMINIO_DE_LAS_CONSOLAS = "pedernal.com.ar";

/**
 * Los clientes con base propia que tienen su CONSOLA de plataforma dedicada (dueño, 14/12/2026, «Si»: consola de HDN de solo lectura, HDN-1 opción A; DEC-CI-004). Lista CERRADA.
 * El proyecto de Vercel y el host NO se escriben: salen del código del cliente (`pedernal-plataforma-<codigo>` y `consola-<codigo>.pedernal.com.ar`), así que ninguna consola puede
 * apuntar al proyecto de otro cliente, a la consola de preview (`pedernal-plataforma`) ni a un dominio del cliente. El id del proyecto lo da Vercel cuando el dueño lo crea y se
 * confirma contra su API en cada corrida (por nombre y equipo). Previene: cargar variables o desplegar la consola en el proyecto equivocado por un texto libre.
 */
export const CLIENTES_CON_CONSOLA: readonly string[] = ["cliente-hdn"];

export type ConsolaDeCliente = Readonly<{
  /** `cliente-<codigo>`: el mismo ambiente de `migrar.yml` y del Environment de GitHub. */
  ambiente: string;
  /** El NOMBRE del proyecto de Vercel de la consola (no su id). */
  nombreDelProyecto: string;
  /** El host donde atiende la consola, sin esquema. */
  host: string;
}>;

/** La consola de un cliente de la lista cerrada, o `null` (falla cerrado) si el texto no es un cliente con base propia que tenga consola. */
export function leerConsolaDeCliente(
  texto: string | undefined,
  conConsola: readonly string[] = CLIENTES_CON_CONSOLA,
  clientes: Readonly<Record<string, string>> = PROYECTOS_DE_VERCEL_DE_CLIENTES,
): ConsolaDeCliente | null {
  const pedido = leerPedidoDeVercel(texto, clientes);
  if (pedido === null || !CODIGO_DE_CLIENTE.test(pedido.texto)) return null;
  if (!conConsola.includes(pedido.texto)) return null;
  const codigo = pedido.texto.slice("cliente-".length);
  return {
    ambiente: pedido.texto,
    nombreDelProyecto: `pedernal-plataforma-${codigo}`,
    host: `consola-${codigo}.${DOMINIO_DE_LAS_CONSOLAS}`,
  };
}

/** El id de un proyecto de Vercel (`prj_…`): la forma que se acepta de la API antes de usarlo. */
export function esIdDeProyectoDeVercel(texto: unknown): texto is string {
  return typeof texto === "string" && ID_DE_PROYECTO_DE_VERCEL.test(texto);
}

/**
 * Lo que la aplicación PROHÍBE que exista (`VARIABLES_PROHIBIDAS` y `PREFIJO_PROHIBIDO` de
 * `src/composicion/entorno.ts`). Se repite acá porque el script se carga con Node sin compilar y ese
 * archivo importa sin extensión; `test/arquitectura/vercel-prohibidas.test.ts` falla si las dos listas
 * se separan.
 */
export const VARIABLES_PROHIBIDAS_EN_VERCEL: readonly string[] = [
  "BETTER_AUTH_TELEMETRY",
  "BETTER_AUTH_SECRET",
  "BETTER_AUTH_URL",
  "BETTER_AUTH_SECRETS",
  "BETTER_AUTH_TRUSTED_ORIGINS",
  "BETTER_AUTH_TELEMETRY_ENDPOINT",
  "BETTER_AUTH_TELEMETRY_ID",
  "AUTH_SECRET",
  "AUTH_URL",
  "DATABASE_URL",
  "DATABASE_URL_UNPOOLED",
];
export const PREFIJO_PROHIBIDO_EN_VERCEL = "POSTGRES_";

/** Lo que no debe quedar en Vercel: lo prohibido por la aplicación y la cadena de dueño de la base. */
export function sobraEnVercel(nombre: string): boolean {
  return (
    VARIABLES_PROHIBIDAS_EN_VERCEL.includes(nombre) ||
    nombre.startsWith(PREFIJO_PROHIBIDO_EN_VERCEL) ||
    nombre === NOMBRE_DE_LA_CADENA_DE_DUENO
  );
}

/**
 * Lo que la guía (`apps/web/PRIMER-DESPLIEGUE.md`, B.5, «Lo que NO debe existir») también pide fuera de Vercel pero que
 * `--vercel` NO borra: la cadena del dueño con su nombre de GitHub y los roles que la web no recibe. Solo el chequeo de
 * `cargar-entorno` los INFORMA (por nombre); no se suman a `sobraEnVercel` para no cambiar lo que borra el otro comando.
 */
export const SOLO_AVISAR_SI_ESTAN_EN_VERCEL: readonly string[] = [
  "PEDERNAL_DB_DUENO_DIRECTA",
  "PEDERNAL_DB_PLATAFORMA",
  "PEDERNAL_DB_GRUPO",
];

/** Lo que `cargar-entorno` informa si existe en el destino: todo lo que sobra más lo que la guía pide fuera. */
export function noDebeEstarEnVercel(nombre: string): boolean {
  return sobraEnVercel(nombre) || SOLO_AVISAR_SI_ESTAN_EN_VERCEL.includes(nombre);
}

/** Una variable del proyecto tal como la lista Vercel (sin su valor: las sensibles no lo devuelven). */
export type VariableRemota = Readonly<{
  id: string;
  key: string;
  type: string;
  target: readonly string[];
  /** Atada a una rama de preview: pisa a la general en esa rama. */
  gitBranch: string | null;
  customEnvironmentIds: readonly string[];
}>;

function listaDeTextos(valor: unknown): string[] | null {
  if (valor === undefined || valor === null) return [];
  if (typeof valor === "string") return [valor];
  if (Array.isArray(valor) && valor.every((e) => typeof e === "string")) return [...valor];
  return null;
}

/**
 * Las variables de la respuesta de la lista (`{ envs: [...] }`), o `null` si no tiene esa forma. Es
 * estricta a propósito: una respuesta que no se entiende no se interpreta como «no hay variables»
 * (eso haría creer que no sobra nada ni que falta algo).
 */
export function leerVariablesRemotas(cuerpo: unknown): VariableRemota[] | null {
  const envs = (cuerpo as { envs?: unknown } | null)?.envs;
  if (!Array.isArray(envs)) return null;
  const variables: VariableRemota[] = [];
  for (const crudo of envs as unknown[]) {
    const e = crudo as Record<string, unknown> | null;
    const target = listaDeTextos(e?.["target"]);
    const personalizados = listaDeTextos(e?.["customEnvironmentIds"]);
    if (
      typeof e?.["id"] !== "string" ||
      typeof e["key"] !== "string" ||
      target === null ||
      personalizados === null
    ) {
      return null;
    }
    variables.push({
      id: e["id"],
      key: e["key"],
      type: typeof e["type"] === "string" ? e["type"] : "",
      target,
      gitBranch:
        typeof e["gitBranch"] === "string" && e["gitBranch"] !== "" ? e["gitBranch"] : null,
      customEnvironmentIds: personalizados,
    });
  }
  return variables;
}

/**
 * Los secretos que se pueden generar sin intervención, al azar, cada uno con la forma que exige el validador de la
 * aplicación (se comprueba en `cargar-entorno.test.ts` con los validadores reales; los nombres, en
 * `test/arquitectura/cargar-entorno-nombres.test.ts`). 32 bytes cada uno; `bytesAlAzar` se inyecta para probar.
 *
 * - `PEDERNAL_CLAVE_CONTEXTO`: `1:` + 64 dígitos hexadecimales, la forma `<kid>:<hex>` de `contexto-firmado.ts`.
 * - `PEDERNAL_CLAVE_CERTIFICADOS`: `c1:` + 64 hexadecimales (`parsearClaveMaestra`, más variedad y distinta de la de contexto).
 * - `PEDERNAL_SECRETO_INVITACIONES`, `PEDERNAL_AUTH_SECRETO_EMPRESA` (≥ 32 caracteres) y `CRON_SECRET` (≥ 16): 64 hexadecimales.
 */
export const VARIABLE_CLAVE_CONTEXTO = "PEDERNAL_CLAVE_CONTEXTO";
export const VARIABLE_SECRETO_INVITACIONES = "PEDERNAL_SECRETO_INVITACIONES";
export const VARIABLE_CLAVE_CERTIFICADOS = "PEDERNAL_CLAVE_CERTIFICADOS";
export const VARIABLE_SECRETO_DE_AUTENTICACION = "PEDERNAL_AUTH_SECRETO_EMPRESA";
export const VARIABLE_SECRETO_DEL_CRON = "CRON_SECRET";
const BYTES_DE_SECRETO = 32;

/** El mismo piso de variedad que `CARACTERES_DISTINTOS_MINIMOS` (autenticación, cron y certificados). */
export const CARACTERES_DISTINTOS_PEDIDOS = 10;
const PREFIJO_DEL_CONTEXTO = "1:";
const PREFIJO_DE_CERTIFICADOS = "c1:";

export const VARIABLES_GENERABLES = [
  VARIABLE_SECRETO_INVITACIONES,
  VARIABLE_SECRETO_DE_AUTENTICACION,
  VARIABLE_SECRETO_DEL_CRON,
  VARIABLE_CLAVE_CERTIFICADOS,
  VARIABLE_CLAVE_CONTEXTO,
] as const;
export type VariableGenerable = (typeof VARIABLES_GENERABLES)[number];

/**
 * El valor al azar de una variable generable. Falla (sin devolver nada) si lo sorteado no tiene la variedad que
 * pide su validador: no se carga un secreto que la aplicación rechazaría al arrancar.
 */
export function generarValor(
  variable: VariableGenerable,
  bytesAlAzar: (cuantos: number) => Uint8Array = (cuantos) => randomBytes(cuantos),
): string {
  const hex = Buffer.from(bytesAlAzar(BYTES_DE_SECRETO)).toString("hex");
  if (
    variable !== VARIABLE_CLAVE_CONTEXTO &&
    variable !== VARIABLE_SECRETO_INVITACIONES &&
    new Set(hex).size < CARACTERES_DISTINTOS_PEDIDOS
  ) {
    throw new RangeError(`no se pudo generar ${variable}: lo sorteado tiene muy poca variedad`);
  }
  if (variable === VARIABLE_CLAVE_CONTEXTO) return `${PREFIJO_DEL_CONTEXTO}${hex}`;
  if (variable === VARIABLE_CLAVE_CERTIFICADOS) return `${PREFIJO_DE_CERTIFICADOS}${hex}`;
  return hex;
}

/** Los dos de `migrar-base --secretos`, en este orden. */
export function generarSecretos(
  bytesAlAzar?: (cuantos: number) => Uint8Array,
): readonly ValorACargar[] {
  const claves: readonly VariableGenerable[] = [
    VARIABLE_CLAVE_CONTEXTO,
    VARIABLE_SECRETO_INVITACIONES,
  ];
  return claves.map((key) => ({
    key,
    value: generarValor(key, bytesAlAzar),
  }));
}

export type ValorACargar = Readonly<{ key: string; value: string }>;

export type Paso =
  /** La variable se borra entera: valía solo para el destino pedido. */
  | Readonly<{ tipo: "borrar"; id: string; key: string }>
  /** La variable vale también para otros destinos: se le quita el pedido y se conservan `target`. */
  | Readonly<{ tipo: "recortar"; id: string; key: string; target: readonly string[] }>
  | Readonly<{
      tipo: "escribir";
      key: string;
      value: string;
      /** Crear y nada más: si la variable ya existe en el destino, Vercel rechaza y no se pisa (`cargar-entorno`). */
      sinPisar?: boolean;
    }>;

export type Plan = Readonly<{
  pasos: readonly Paso[];
  /** Roles que ya tenían contraseña (no hay una nueva) y cuya variable ya está en el destino. */
  yaCargadas: readonly string[];
  /** Roles que ya tenían contraseña y cuya variable NO está en el destino: sin `--rotar` no hay con qué cargarla. */
  faltaRotar: readonly string[];
}>;

function alcanza(variable: VariableRemota, destino: Destino): boolean {
  return variable.target.includes(destino);
}

/** Sacarle el destino a una variable: borrarla si no le queda nada, recortarle el destino si vale para más. */
function sacarDestino(variable: VariableRemota, destino: Destino): Paso {
  const restantes = variable.target.filter((t) => t !== destino);
  return restantes.length === 0 && variable.customEnvironmentIds.length === 0
    ? { tipo: "borrar", id: variable.id, key: variable.key }
    : { tipo: "recortar", id: variable.id, key: variable.key, target: restantes };
}

/** Una variable existente que impide escribir la nuestra tal cual: compartida, no sensible o atada a una rama. */
function chocaConLaEscritura(variable: VariableRemota, destino: Destino): boolean {
  return (
    alcanza(variable, destino) &&
    (variable.target.length > 1 ||
      variable.customEnvironmentIds.length > 0 ||
      variable.type !== "sensitive" ||
      variable.gitBranch !== null)
  );
}

/**
 * Los pasos, en este orden: cada escritura (con lo que choca, justo antes de ella), primero las de las
 * contraseñas —lo que no se puede volver a ver— y después los secretos, y al final lo que sobra. Si algo
 * falla, lo importante ya quedó hecho.
 */
export function planificar(
  entrada: Readonly<{
    destino: Destino;
    existentes: readonly VariableRemota[];
    /** En el orden en que deben escribirse. */
    paraEscribir: readonly ValorACargar[];
    /** Variables de los roles que ya tenían LOGIN y no recibieron contraseña. */
    intactas: readonly string[];
  }>,
): Plan {
  const { destino, existentes } = entrada;
  const pasos: Paso[] = [];
  for (const { key, value } of entrada.paraEscribir) {
    for (const variable of existentes) {
      if (variable.key === key && chocaConLaEscritura(variable, destino)) {
        pasos.push(sacarDestino(variable, destino));
      }
    }
    pasos.push({ tipo: "escribir", key, value });
  }
  for (const variable of existentes) {
    if (sobraEnVercel(variable.key) && alcanza(variable, destino)) {
      pasos.push(sacarDestino(variable, destino));
    }
  }
  const estaCargada = (nombre: string) =>
    existentes.some((v) => v.key === nombre && alcanza(v, destino));
  return {
    pasos,
    yaCargadas: entrada.intactas.filter(estaCargada),
    faltaRotar: entrada.intactas.filter((nombre) => !estaCargada(nombre)),
  };
}
