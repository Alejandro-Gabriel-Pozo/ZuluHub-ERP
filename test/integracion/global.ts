import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import type { TestProject } from "vitest/node";
import {
  instalarClaveDeContexto,
  type ClaveDeContexto,
} from "../../src/adaptadores/postgres/contexto-firmado";
import { aplicarMigraciones } from "../../src/adaptadores/postgres/migraciones";
import { sembrarAdminsDePrueba } from "./admins-de-prueba";
import { sembrarMarcaPrincipalDePrueba } from "./marcas-de-prueba";
import { OPCIONES_DE_BASE, fijarLaZonaDeLaBase } from "./opciones-de-base";

/**
 * Base compartida de las pruebas de integración: se crea una base descartable, se migra, se les da
 * LOGIN a los siete roles con contraseñas al azar de esta corrida, y se borra al terminar.
 *
 * Variable: PRUEBAS_DATABASE_URL = cadena de un rol con permiso para crear bases y roles (por
 * ejemplo, un Postgres local o el servicio del CI). El valor no está en el repositorio.
 * Sin la variable las pruebas de integración se saltean, salvo en el CI, donde faltar es un error.
 */

export type BaseDePruebas = Readonly<{
  /** Cadena del administrador del servidor (crear bases descartables para pruebas que cambian la instalación). */
  admin: string;
  /** Cadena del dueño de la base (migraciones y preparación de datos). */
  dueno: string;
  app: string;
  grupo: string;
  trabajos: string;
  plataforma: string;
  /** El rol de la librería de autenticación (sin acceso a tablas de negocio). */
  autenticacion: string;
  /** El rol público (0007): lee las columnas públicas de las marcas SIN contexto firmado. */
  publico: string;
  /** El rol de la landing (captación): escribe solo la solicitud que su contexto firmado (claim `c`) nombra. */
  captacion: string;
  /** El formulario público de consulta de alojamiento (0490): solo deja consultas, con contexto firmado de su empresa. */
  formulario: string;
  /** Clave de firma del contexto de ESTA corrida (kid 1), instalada en la base con `dueno`. */
  clave: ClaveDeContexto;
}>;

declare module "vitest" {
  export interface ProvidedContext {
    baseDePruebas: BaseDePruebas | null;
    /** La carpeta de reservas de valores únicos de la corrida (`unicos.ts`): un puesto por archivo de pruebas. `null` sin corrida de integración. */
    reservaDeUnicos: string | null;
    /**
     * La clave del login del rol de SOLO LECTURA de la consola de plataforma (`pedernal_plataforma_lectura`, 0164) en ESTA corrida. El rol es del clúster y nace sin login (lo da el
     * workflow en la realidad): la preparación se lo da una sola vez, como a los otros siete, para que ningún archivo de pruebas se lo cambie al otro. Con ella y el usuario
     * `pedernal_plataforma_lectura` cualquier prueba arma su cadena sobre `dueno` (la base propia que use). `null` sin corrida de integración.
     */
    claveDeLectura: string | null;
  }
}

const ROLES = [
  "app",
  "grupo",
  "trabajos",
  "plataforma",
  "autenticacion",
  "publico",
  "captacion",
  "formulario",
] as const;

function conBase(url: string, base: string): string {
  const u = new URL(url);
  u.pathname = `/${base}`;
  return u.toString();
}

function conUsuario(url: string, usuario: string, clave: string): string {
  const u = new URL(url);
  u.username = usuario;
  u.password = clave;
  return u.toString();
}

export default async function setup(project: TestProject): Promise<() => Promise<void>> {
  const urlAdmin = process.env["PRUEBAS_DATABASE_URL"];
  // La mutación corre solo las pruebas sin base: lo indica con esta variable.
  if (process.env["PEDERNAL_SIN_INTEGRACION"] === "1") {
    project.provide("baseDePruebas", null);
    project.provide("reservaDeUnicos", null);
    project.provide("claveDeLectura", null);
    return () => Promise.resolve();
  }
  if (urlAdmin === undefined || urlAdmin === "") {
    if (process.env["CI"] === "true") {
      throw new Error(
        "En el CI falta PRUEBAS_DATABASE_URL: las pruebas de integración no pueden saltearse.",
      );
    }
    project.provide("baseDePruebas", null);
    project.provide("reservaDeUnicos", null);
    project.provide("claveDeLectura", null);
    return () => Promise.resolve();
  }

  // Una carpeta de reservas por corrida: cada archivo de pruebas toma en ella un puesto de valores únicos (`unicos.ts`).
  const reservaDeUnicos = mkdtempSync(join(tmpdir(), "pedernal-unicos-"));
  project.provide("reservaDeUnicos", reservaDeUnicos);
  const nombre = `pedernal_it_${randomBytes(8).toString("hex")}`;
  const admin = new pg.Client({ connectionString: urlAdmin });
  await admin.connect();
  await admin.query(`CREATE DATABASE ${nombre} ${OPCIONES_DE_BASE}`);
  await fijarLaZonaDeLaBase(admin, nombre);

  const urlDueno = conBase(urlAdmin, nombre);
  await aplicarMigraciones(urlDueno, join(import.meta.dirname, "../../migraciones"), {
    sincronizarPlantillas: true,
  });

  // Clave de contexto al azar por corrida: nunca se repite ni se escribe en el repositorio.
  const claveDeContexto: ClaveDeContexto = { kid: 1, secreto: randomBytes(32) };
  await instalarClaveDeContexto(urlDueno, claveDeContexto);
  await sembrarAdminsDePrueba(urlDueno);
  await sembrarMarcaPrincipalDePrueba(urlDueno);

  const claves = Object.fromEntries(ROLES.map((r) => [r, randomBytes(18).toString("hex")]));
  for (const rol of ROLES) {
    await admin.query(`ALTER ROLE pedernal_${rol} LOGIN PASSWORD '${claves[rol]}'`);
  }
  const claveDeLectura = randomBytes(18).toString("hex");
  await admin.query(`ALTER ROLE pedernal_plataforma_lectura LOGIN PASSWORD '${claveDeLectura}'`);
  project.provide("claveDeLectura", claveDeLectura);
  const url = (rol: (typeof ROLES)[number]) =>
    conUsuario(urlDueno, `pedernal_${rol}`, claves[rol] as string);

  project.provide("baseDePruebas", {
    admin: urlAdmin,
    dueno: urlDueno,
    app: url("app"),
    grupo: url("grupo"),
    trabajos: url("trabajos"),
    plataforma: url("plataforma"),
    autenticacion: url("autenticacion"),
    publico: url("publico"),
    captacion: url("captacion"),
    formulario: url("formulario"),
    clave: claveDeContexto,
  });

  return async () => {
    rmSync(reservaDeUnicos, { recursive: true, force: true });
    for (const rol of ROLES) await admin.query(`ALTER ROLE pedernal_${rol} NOLOGIN`);
    await admin.query("ALTER ROLE pedernal_plataforma_lectura NOLOGIN");
    await admin.query(`DROP DATABASE ${nombre} WITH (FORCE)`);
    await admin.end();
  };
}
