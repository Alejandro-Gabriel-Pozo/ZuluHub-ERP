/**
 * El ENSAYO de las migraciones pendientes sobre una copia de seguridad ya restaurada en un Postgres DESCARTABLE (lo corre `probar-restauracion-de-cliente.yml`, nunca contra Neon).
 * Aplica TODAS las pendientes de una vez con el mismo comando que la migración de verdad (`ejecutarMigracion --aplicar`), conectado como el dueño real de la base (sin superusuario, para que un permiso que
 * falte en el hotel falle acá), y compara el antes y el después.
 *
 * El repositorio es PÚBLICO: el informe público dice qué cambió, nunca cuánto. Todo número que muestre volumen del cliente (filas, tamaño, resultados de los chequeos) y el texto completo de un error van al
 * informe privado, que el workflow cifra antes de subirlo.
 */
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { PATRON_DE_ARCHIVO } from "../src/adaptadores/postgres/migraciones.ts";
import { VARIABLE_DE_LA_CADENA, ejecutarMigracion } from "./ejecutar-migracion.ts";

export type EntradaDelEnsayo = Readonly<{
  /** Superusuario del descartable: lee conteos sin que la seguridad por fila esconda nada. */
  urlDelSuperusuario: string;
  /** El dueño real de la base, restaurado sin superusuario: con él se migra. */
  urlDelDueno: string;
  carpeta: string;
  /** Un archivo `.sql` por chequeo posterior; cada uno devuelve UN número. */
  carpetaDeChequeos: string;
  /** Solo para las pruebas: por defecto es el comando real. */
  migrar?: typeof ejecutarMigracion;
}>;

export type ResultadoDelEnsayo = Readonly<{
  ok: boolean;
  publico: readonly string[];
  privado: Readonly<Record<string, unknown>>;
}>;

export class ErrorDeEnsayo extends Error {}

const SERVIDORES_DESCARTABLES = new Set(["127.0.0.1", "localhost"]);

/** El ensayo escribe en la base: solo se acepta una de ESTA máquina (lista de permitidos), nunca Neon ni otra remota. */
export function exigirDescartable(url: string): void {
  let leida: URL;
  try {
    leida = new URL(url);
  } catch {
    throw new ErrorDeEnsayo("la cadena de conexión del ensayo no tiene un formato válido");
  }
  if (!SERVIDORES_DESCARTABLES.has(leida.hostname) || leida.searchParams.has("host")) {
    throw new ErrorDeEnsayo("el ensayo solo corre contra el Postgres descartable de esta máquina");
  }
}

type Foto = Readonly<{
  filas: ReadonlyMap<string, string>;
  huellas: ReadonlyMap<string, string>;
  registradas: ReadonlyMap<string, number>;
  sinValidar: readonly string[];
  roles: ReadonlyMap<string, string>;
  bytes: string;
}>;

async function sacarFoto(url: string): Promise<Foto> {
  const cliente = new pg.Client({ connectionString: url });
  await cliente.connect();
  try {
    const tablas = await cliente.query<{ esquema: string; tabla: string }>(
      `SELECT n.nspname AS esquema, c.relname AS tabla FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE c.relkind IN ('r', 'p') AND NOT c.relispartition AND n.nspname NOT IN ('pg_catalog', 'information_schema')
          AND n.nspname NOT LIKE 'pg\\_%' ORDER BY 1, 2`,
    );
    const filas = new Map<string, string>();
    const huellas = new Map<string, string>();
    for (const { esquema, tabla } of tablas.rows) {
      const nombre = `${pg.escapeIdentifier(esquema)}.${pg.escapeIdentifier(tabla)}`;
      const r = await cliente.query<{ filas: string; huella: string }>(
        `SELECT count(*)::text AS filas, COALESCE(sum(hashtextextended(t::text, 0)), 0)::text AS huella FROM ${nombre} t`,
      );
      filas.set(`${esquema}.${tabla}`, r.rows[0]?.filas ?? "0");
      huellas.set(`${esquema}.${tabla}`, r.rows[0]?.huella ?? "0");
    }
    const hayRegistro = await cliente.query<{ hay: boolean }>(
      "SELECT to_regclass('public.migracion') IS NOT NULL AS hay",
    );
    const registradas = new Map<string, number>();
    if (hayRegistro.rows[0]?.hay === true) {
      const r = await cliente.query<{ nombre: string; desde: string }>(
        "SELECT nombre, (extract(epoch FROM aplicada_en) * 1000)::text AS desde FROM public.migracion",
      );
      for (const fila of r.rows) registradas.set(fila.nombre, Number(fila.desde));
    }
    const sinValidar = await cliente.query<{ que: string }>(
      `SELECT 'restricción ' || conrelid::regclass || '.' || conname AS que FROM pg_constraint WHERE NOT convalidated
       UNION ALL SELECT 'índice ' || indexrelid::regclass FROM pg_index WHERE NOT indisvalid
       UNION ALL SELECT 'disparador apagado ' || tgrelid::regclass || '.' || tgname FROM pg_trigger WHERE tgenabled = 'D'
       ORDER BY 1`,
    );
    const roles = await cliente.query<{ rol: string; permisos: string }>(
      `SELECT r.rolname AS rol, (SELECT count(*) FROM information_schema.role_table_grants g WHERE g.grantee = r.rolname)::text AS permisos
         FROM pg_roles r WHERE r.rolname LIKE 'pedernal\\_%' ORDER BY 1`,
    );
    const bytes = await cliente.query<{ bytes: string }>(
      "SELECT pg_database_size(current_database())::text AS bytes",
    );
    return {
      filas,
      huellas,
      registradas,
      sinValidar: sinValidar.rows.map((f) => f.que),
      roles: new Map(roles.rows.map((f) => [f.rol, f.permisos])),
      bytes: bytes.rows[0]?.bytes ?? "0",
    };
  } finally {
    await cliente.end();
  }
}

async function unaFila<T extends pg.QueryResultRow>(url: string, sql: string): Promise<T> {
  const cliente = new pg.Client({ connectionString: url });
  await cliente.connect();
  try {
    const r = await cliente.query<T>(sql);
    return r.rows[0] as T;
  } finally {
    await cliente.end();
  }
}

/** Cada chequeo corre en una transacción de SOLO LECTURA y tiene que devolver una fila, una columna, un entero. */
async function correrChequeos(url: string, carpeta: string) {
  const archivos = (await readdir(carpeta)).filter((n) => n.endsWith(".sql")).sort();
  const resultados: { chequeo: string; valor: string | null; error: string | null }[] = [];
  for (const archivo of archivos) {
    const sql = await readFile(join(carpeta, archivo), "utf8");
    const cliente = new pg.Client({ connectionString: url });
    await cliente.connect();
    try {
      await cliente.query("BEGIN TRANSACTION READ ONLY");
      // Protocolo extendido (`queryMode`, que los tipos de `pg` no declaran): una sola sentencia por consulta, así un `COMMIT;` colado falla.
      const consulta = {
        text: sql,
        rowMode: "array",
        queryMode: "extended",
      } as pg.QueryArrayConfig;
      const r = await cliente.query<unknown[]>(consulta);
      const celda = r.rows[0]?.[0];
      const valor = typeof celda === "string" || typeof celda === "number" ? String(celda) : "";
      const bien = r.rows.length === 1 && r.fields.length === 1 && /^-?\d+$/.test(valor);
      resultados.push({
        chequeo: archivo,
        valor: bien ? valor : null,
        error: bien ? null : "no devolvió un único número",
      });
    } catch (falla) {
      resultados.push({
        chequeo: archivo,
        valor: null,
        error: falla instanceof Error ? falla.message : "falla",
      });
    } finally {
      await cliente.end();
    }
  }
  return resultados;
}

const segundos = (ms: number) => `${(Math.max(ms, 0) / 1000).toFixed(1)} s`;

export async function ensayarMigraciones(entrada: EntradaDelEnsayo): Promise<ResultadoDelEnsayo> {
  exigirDescartable(entrada.urlDelSuperusuario);
  exigirDescartable(entrada.urlDelDueno);
  const dueno = await unaFila<{ superusuario: boolean }>(
    entrada.urlDelDueno,
    "SELECT rolsuper AS superusuario FROM pg_roles WHERE rolname = current_user",
  );
  if (dueno.superusuario) {
    throw new ErrorDeEnsayo(
      "el rol con el que se migraría es superusuario: el ensayo no detectaría un permiso que falte",
    );
  }

  const migrar = entrada.migrar ?? ejecutarMigracion;
  const salida: string[] = [];
  const correr = (argumento: string) =>
    migrar({
      argumentos: [argumento],
      entorno: { [VARIABLE_DE_LA_CADENA]: entrada.urlDelDueno },
      carpeta: entrada.carpeta,
      info: (linea) => salida.push(linea),
      error: (linea) => salida.push(linea),
      comando: () => undefined,
    });

  const antes = await sacarFoto(entrada.urlDelSuperusuario);
  const archivos = (await readdir(entrada.carpeta)).filter((n) => PATRON_DE_ARCHIVO.test(n)).sort();
  const pendientes = archivos.filter((n) => !antes.registradas.has(n));
  const inicio = Date.now();
  const codigo = await correr("--aplicar");
  const { fin } = await unaFila<{ fin: string }>(
    entrada.urlDelSuperusuario,
    "SELECT (extract(epoch FROM clock_timestamp()) * 1000)::text AS fin",
  );
  const total = Date.now() - inicio;
  const lineasDeAplicar = salida.splice(0);
  const despues = await sacarFoto(entrada.urlDelSuperusuario);

  const aplicadas = [...despues.registradas]
    .filter(([nombre]) => !antes.registradas.has(nombre))
    .sort(([a], [b]) => a.localeCompare(b));
  // La duración sale de la marca de inicio de cada transacción: la de la siguiente marca el final de la anterior.
  const duraciones = aplicadas.map(([nombre, desde], i) => ({
    nombre,
    ms: (aplicadas[i + 1]?.[1] ?? Number(fin)) - desde,
  }));

  await correr("--ver");
  const alDia = salida.some((l) => l.includes("la base está al día"));
  const chequeos = await correrChequeos(entrada.urlDelSuperusuario, entrada.carpetaDeChequeos);

  const tablas = [...new Set([...antes.filas.keys(), ...despues.filas.keys()])].sort();
  const estadoDe = (t: string): string => {
    if (!antes.filas.has(t)) return "nueva";
    if (!despues.filas.has(t)) return "YA NO ESTÁ";
    if (antes.filas.get(t) !== despues.filas.get(t)) return "cambió la cantidad de filas";
    return antes.huellas.get(t) === despues.huellas.get(t) ? "no cambió" : "cambió el contenido";
  };
  const nuevosSinValidar = despues.sinValidar.filter((o) => !antes.sinValidar.includes(o));
  const rolesQueFaltan = [
    ...[...antes.roles.keys()].filter((r) => !despues.roles.has(r)),
    ...(despues.roles.has("pedernal_app") ? [] : ["pedernal_app"]),
  ];
  const chequeosMal = chequeos.filter((c) => c.error !== null);
  const falla = codigo === 0 ? null : (pendientes.find((n) => !despues.registradas.has(n)) ?? null);
  const ok =
    codigo === 0 &&
    alDia &&
    nuevosSinValidar.length === 0 &&
    rolesQueFaltan.length === 0 &&
    chequeosMal.length === 0;

  const estadoSql = /\[([0-9A-Z]{5})\]\s*$/.exec(
    lineasDeAplicar.find((l) => l.startsWith("ERROR:")) ?? "",
  )?.[1];
  const cambiadas = tablas.filter((t) => estadoDe(t) !== "no cambió");
  const publico = [
    `ENSAYO: ${ok ? "OK" : "FALLA"}`,
    `Última migración de la copia: ${[...antes.registradas.keys()].sort().at(-1) ?? "ninguna"}`,
    `Pendientes: ${pendientes.length}. Aplicadas: ${aplicadas.length}. Tiempo total: ${segundos(total)}.`,
    ...duraciones.map((d) => `  ${d.nombre}: ${segundos(d.ms)}`),
    ...(codigo === 0
      ? []
      : [
          `FALLÓ: ${falla ?? "después de aplicar las migraciones (plantillas de permisos)"}${estadoSql === undefined ? "" : ` [${estadoSql}]`}. El texto completo está en el informe cifrado.`,
          "Cada migración es su propia transacción: en el hotel quedarían aplicadas las anteriores a la que falló, y volver atrás es con el snapshot de Neon que crea `migrar.yml`.",
        ]),
    `«migrar --ver» después: ${alDia ? "al día" : "NO quedó al día"}.`,
    `Tablas: ${tablas.length}. Sin cambios: ${tablas.length - cambiadas.length}.`,
    ...cambiadas.map((t) => `  ${t}: ${estadoDe(t)}`),
    nuevosSinValidar.length === 0
      ? "Restricciones, índices y disparadores: ninguno nuevo sin validar."
      : `SIN VALIDAR o apagados (nuevos): ${nuevosSinValidar.join("; ")}`,
    `Roles de la aplicación: ${[...despues.roles.keys()].join(", ") || "ninguno"}.${rolesQueFaltan.length === 0 ? "" : ` FALTAN: ${rolesQueFaltan.join(", ")}`}`,
    `Chequeos posteriores: ${chequeos.length - chequeosMal.length} corridos bien, ${chequeosMal.length} con falla${chequeosMal.length === 0 ? "" : ` (${chequeosMal.map((c) => c.chequeo).join(", ")})`}.`,
    "Este ensayo NO reproduce los bloqueos con la aplicación prendida ni los tiempos de Neon.",
  ];

  return {
    ok,
    publico,
    privado: {
      resultado: ok ? "OK" : "FALLA",
      salidaDeMigrar: lineasDeAplicar,
      tablas: tablas.map((t) => ({
        tabla: t,
        estado: estadoDe(t),
        filasAntes: antes.filas.get(t) ?? null,
        filasDespues: despues.filas.get(t) ?? null,
      })),
      permisosPorRol: {
        antes: Object.fromEntries(antes.roles),
        despues: Object.fromEntries(despues.roles),
      },
      sinValidar: { antes: antes.sinValidar, despues: despues.sinValidar },
      bytes: { antes: antes.bytes, despues: despues.bytes },
      chequeos,
    },
  };
}
