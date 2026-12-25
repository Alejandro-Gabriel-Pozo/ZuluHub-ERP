import { randomBytes } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import {
  ErrorDeEnsayo,
  ensayarMigraciones,
  exigirDescartable,
  type EntradaDelEnsayo,
} from "../../scripts/ensayo-de-migraciones";

/**
 * El ensayo de migraciones sobre una copia restaurada. Previene: que escriba en una base que no sea la descartable, que corra como superusuario (no vería un permiso que falta en el hotel), que el informe
 * PÚBLICO muestre cantidades o datos del cliente, que un chequeo posterior escriba, y que una falla se informe como éxito. El comando de migrar se reemplaza: lo que se prueba es la foto, la comparación y el informe.
 */
const base = inject("baseDePruebas");

describe("el ensayo solo acepta el Postgres de esta máquina", () => {
  it.each([
    "postgresql://u:c@ep-algo.sa-east-1.aws.neon.tech/neondb",
    "postgresql://u:c@10.0.0.5:5432/x",
    "postgresql://u:c@127.0.0.1:5432/x?host=ep-algo.neon.tech",
    "no es una cadena",
  ])("rechaza %s", (url) => {
    expect(() => exigirDescartable(url)).toThrow(ErrorDeEnsayo);
  });

  it.each(["postgresql://u:c@127.0.0.1:5543/hdn_ensayo", "postgresql://u:c@localhost/hdn_ensayo"])(
    "acepta %s",
    (url) => {
      expect(() => exigirDescartable(url)).not.toThrow();
    },
  );
});

describe.skipIf(base === null)("el ensayo sobre una base descartable", () => {
  const sufijo = randomBytes(6).toString("hex");
  const nombre = `pedernal_it_ensayo_${sufijo}`;
  const rol = `ensayo_dueno_${sufijo}`;
  let admin: pg.Client;
  let chequeos: string;
  let superusuario = "";
  let dueno = "";

  const comoDueno = async (sql: string) => {
    const c = new pg.Client({ connectionString: dueno });
    await c.connect();
    try {
      await c.query(sql);
    } finally {
      await c.end();
    }
  };

  beforeAll(async () => {
    if (base === null) return;
    const clave = randomBytes(18).toString("hex");
    admin = new pg.Client({ connectionString: base.admin });
    await admin.connect();
    await admin.query(`CREATE ROLE ${rol} LOGIN NOSUPERUSER BYPASSRLS PASSWORD '${clave}'`);
    await admin.query(`CREATE DATABASE ${nombre} OWNER ${rol}`);
    const s = new URL(base.admin);
    s.pathname = `/${nombre}`;
    superusuario = s.toString();
    const d = new URL(superusuario);
    d.username = rol;
    d.password = clave;
    dueno = d.toString();
    await comoDueno(
      `CREATE TABLE migracion (nombre text PRIMARY KEY, checksum text NOT NULL, aplicada_en timestamptz NOT NULL DEFAULT now());
       CREATE TABLE huesped (nombre text NOT NULL);
       INSERT INTO huesped SELECT 'Persona de prueba' FROM generate_series(1, 7);`,
    );
    chequeos = await mkdtemp(join(tmpdir(), "chequeos-"));
  }, 60_000);

  afterAll(async () => {
    if (base === null) return;
    await rm(chequeos, { recursive: true, force: true });
    await admin.query(`DROP DATABASE ${nombre} WITH (FORCE)`);
    await admin.query(`DROP ROLE ${rol}`);
    await admin.end();
  });

  /** Un «migrar» de mentira: `--aplicar` corre `sql` y sale con `codigo`; `--ver` dice «al día». */
  const migrarFalso =
    (sql: string, codigo = 0, error = ""): NonNullable<EntradaDelEnsayo["migrar"]> =>
    async (e) => {
      if (e.argumentos[0] === "--ver") {
        e.info("RESULTADO: la base está al día, no hay nada para aplicar.");
        return 0;
      }
      await comoDueno(sql);
      if (error !== "") e.error(error);
      return codigo;
    };

  const ensayar = async (migrar: NonNullable<EntradaDelEnsayo["migrar"]>, archivos: string[]) => {
    const carpeta = await mkdtemp(join(tmpdir(), "migraciones-"));
    for (const archivo of archivos) await writeFile(join(carpeta, archivo), "SELECT 1;\n");
    try {
      return await ensayarMigraciones({
        urlDelSuperusuario: superusuario,
        urlDelDueno: dueno,
        carpeta,
        carpetaDeChequeos: chequeos,
        migrar,
      });
    } finally {
      await rm(carpeta, { recursive: true, force: true });
    }
  };

  const chequeo = (sql: string) => writeFile(join(chequeos, "uno.sql"), sql);

  it("no corre si el rol con el que migraría es superusuario", async () => {
    await expect(
      ensayarMigraciones({
        urlDelSuperusuario: superusuario,
        urlDelDueno: superusuario,
        carpeta: chequeos,
        carpetaDeChequeos: chequeos,
      }),
    ).rejects.toThrow("superusuario");
  });

  it("el informe público dice qué cambió, sin cantidades; las cantidades van en el privado", async () => {
    await chequeo("SELECT count(*) FROM huesped;\n");
    const r = await ensayar(
      migrarFalso(
        `INSERT INTO migracion (nombre, checksum) VALUES ('0001_a.sql', 'x');
         CREATE TABLE nueva_tabla (id int);
         INSERT INTO huesped VALUES ('Otra persona de prueba');`,
      ),
      ["0001_a.sql"],
    );
    expect(r.ok, r.publico.join("\n")).toBe(true);
    expect(r.publico).toContain("  public.huesped: cambió la cantidad de filas");
    expect(r.publico).toContain("  public.nueva_tabla: nueva");
    expect(r.publico.some((l) => /^ {2}0001_a\.sql: \d+\.\d s$/.test(l))).toBe(true);
    expect(r.publico.join("\n")).not.toContain("persona de prueba");
    expect(r.privado["tablas"]).toContainEqual({
      tabla: "public.huesped",
      estado: "cambió la cantidad de filas",
      filasAntes: "7",
      filasDespues: "8",
    });
    expect(r.privado["chequeos"]).toEqual([{ chequeo: "uno.sql", valor: "8", error: null }]);
  });

  it("si una migración falla: nombra cuál y el código, y el texto con datos queda solo en el privado", async () => {
    await chequeo("SELECT 1;\n");
    const error = "ERROR: llave duplicada detalle: (nombre)=(Persona Secreta) [23505]";
    const r = await ensayar(migrarFalso("SELECT 1", 1, error), ["0001_a.sql", "0002_b.sql"]);
    expect(r.ok).toBe(false);
    expect(r.publico).toContain(
      "FALLÓ: 0002_b.sql [23505]. El texto completo está en el informe cifrado.",
    );
    expect(r.publico.join("\n")).not.toContain("Persona Secreta");
    expect(r.privado["salidaDeMigrar"]).toContain(error);
  });

  it.each([
    ["devuelve un texto", "SELECT nombre FROM huesped LIMIT 1"],
    ["devuelve dos filas", "SELECT generate_series(1, 2)"],
    ["escribe", "DELETE FROM huesped"],
    ["trae dos sentencias", "COMMIT; DELETE FROM huesped"],
  ])("un chequeo que %s se informa como falla y no cambia nada", async (_, sql) => {
    await chequeo(sql);
    const r = await ensayar(migrarFalso("SELECT 1"), []);
    expect(r.ok).toBe(false);
    expect(r.publico).toContain("Chequeos posteriores: 0 corridos bien, 1 con falla (uno.sql).");
    expect(r.privado["tablas"]).toContainEqual(
      expect.objectContaining({ tabla: "public.huesped", estado: "no cambió" }),
    );
  });
});
