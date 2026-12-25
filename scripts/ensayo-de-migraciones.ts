/**
 * El ENSAYO de las migraciones pendientes sobre una copia de seguridad ya restaurada en un Postgres DESCARTABLE (lo corre `probar-restauracion-de-cliente.yml`, nunca contra Neon).
 * Aplica TODAS las pendientes de una vez con el mismo comando que la migración de verdad (`ejecutarMigracion --aplicar`), conectado como el dueño real de la base (sin superusuario, para que un permiso que
 * falte en el hotel falle acá), y compara el antes y el después.
 *
 * El repositorio es PÚBLICO: el informe público dice qué cambió, nunca cuánto. Todo número que muestre volumen del cliente (filas, tamaño, resultados de los chequeos) y el texto completo de un error van al
 * informe privado, que el workflow cifra antes de subirlo.
 */
import { readdir } from "node:fs/promises";
import {
  ahoraDeLaBase,
  correrChequeos,
  esSuperusuario,
  sacarFoto,
} from "../src/adaptadores/postgres/foto-de-ensayo.ts";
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

const segundos = (ms: number) => `${(Math.max(ms, 0) / 1000).toFixed(1)} s`;

export async function ensayarMigraciones(entrada: EntradaDelEnsayo): Promise<ResultadoDelEnsayo> {
  exigirDescartable(entrada.urlDelSuperusuario);
  exigirDescartable(entrada.urlDelDueno);
  if (await esSuperusuario(entrada.urlDelDueno)) {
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
  const fin = await ahoraDeLaBase(entrada.urlDelSuperusuario);
  const total = Date.now() - inicio;
  const lineasDeAplicar = salida.splice(0);
  const despues = await sacarFoto(entrada.urlDelSuperusuario);

  const aplicadas = [...despues.registradas]
    .filter(([nombre]) => !antes.registradas.has(nombre))
    .sort(([a], [b]) => a.localeCompare(b));
  // La duración sale de la marca de inicio de cada transacción: la de la siguiente marca el final de la anterior.
  const duraciones = aplicadas.map(([nombre, desde], i) => ({
    nombre,
    ms: (aplicadas[i + 1]?.[1] ?? fin) - desde,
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
