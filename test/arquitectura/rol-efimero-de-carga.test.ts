import { readFileSync } from "node:fs";
import { join } from "node:path";
import { globSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * La DDL del login efímero de la carga de la carta (`src/adaptadores/postgres/rol-efimero-de-carga.ts`; decisión del dueño, 02/12/2026): el único lugar del código que crea o borra un rol, y solo estas dos
 * sentencias, con estas opciones. El workflow `cargar-carta-de-cliente.yml` usa la cadena del dueño para eso y para leer; esta prueba fija LA LISTA EXACTA de lo que puede hacer con ella en DDL. Cada regla
 * trae su VIOLACIÓN INYECTADA. Previene: un rol efímero con más poder del pedido (superusuario, `BYPASSRLS`, crear roles), membresía en otro rol que `pedernal_app`, un `ALTER ROLE` o `GRANT` colado, un
 * borrado de un rol que no es del flujo, y DDL de roles escrita en otro archivo.
 *
 * Es una lectura del TEXTO (como `workflows-y-neon.test.ts`). Límites que NO ve: SQL armado con texto partido o venido de otro lado.
 */

const RAIZ = join(import.meta.dirname, "../..");
const RUTA = "src/adaptadores/postgres/rol-efimero-de-carga.ts";
const ORIGINAL = readFileSync(join(RAIZ, RUTA), "utf8");

const sinComentarios = (texto: string) =>
  texto
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .filter((l) => !l.trim().startsWith("//"))
    .join("\n");

const CODIGOS = new Set<string>();

function problemasDelAdaptador(texto: string): string[] {
  const t = sinComentarios(texto);
  const problemas: string[] = [];
  const exigir = (codigo: string, cumple: boolean) => {
    CODIGOS.add(codigo);
    if (!cumple) problemas.push(codigo);
  };
  // La DDL es exactamente CREATE ROLE y DROP ROLE.
  exigir(
    "sin-alter-grant-revoke-ni-cambio-de-rol",
    !/\b(ALTER|GRANT|REVOKE)\b|SET\s+(SESSION\s+AUTHORIZATION|ROLE|LOCAL\s+ROLE)/i.test(t),
  );
  exigir(
    "sin-otra-ddl",
    !/\b(CREATE|DROP)\s+(?!ROLE\b)\w+/i.test(t) &&
      !/\b(TRUNCATE|DELETE\s+FROM|INSERT\s+INTO|UPDATE\s+\w+\s+SET)\b/i.test(t),
  );
  exigir("un-solo-create-role", (t.match(/CREATE ROLE/g) ?? []).length === 1);
  exigir(
    "un-solo-drop-role-y-con-if-exists",
    (t.match(/DROP ROLE/g) ?? []).length === 1 && /DROP ROLE IF EXISTS %I/.test(t),
  );
  // El rol creado no puede más de lo pedido: cada atributo de poder va con su NO.
  exigir(
    "sin-poderes-de-mas",
    ["SUPERUSER", "BYPASSRLS", "CREATEROLE", "CREATEDB", "REPLICATION"].every(
      (a) =>
        new RegExp(`NO${a}\\b`).test(t) &&
        !new RegExp(`(?<!NO)\\b${a}\\b`).test(t.replace(/\\bNO${a}\\b/g, "")),
    ) && !/\bWITH\s+ADMIN\b|\bADMIN\s+OPTION\b|\bNOINHERIT\b/i.test(t),
  );
  exigir("vence-solo", /VALID UNTIL %L/.test(t) && /make_interval\(mins => \$3::int\)/.test(t));
  exigir("limite-de-conexiones", /CONNECTION LIMIT %s/.test(t));
  // Miembro de pedernal_app y de ningún otro rol.
  exigir(
    "miembro-solo-de-la-app",
    /IN ROLE %I/.test(t) && /ROL_DE_LA_APLICACION = "pedernal_app"/.test(t),
  );
  exigir("un-solo-in-role", (t.match(/IN ROLE/g) ?? []).length === 1);
  // El nombre y el borrado: solo la forma del flujo.
  const cuerpoDeBorrar = /async function borrar[\s\S]*?\n\}/.exec(t)?.[0] ?? "";
  exigir(
    "borra-solo-la-forma-del-flujo",
    /!FORMA_DEL_ROL_DE_CARGA\.test\(rol\)/.test(cuerpoDeBorrar) &&
      /solo se borra un rol efímero/.test(cuerpoDeBorrar),
  );
  exigir(
    "sentencias-armadas-en-el-servidor",
    /format\('CREATE ROLE %I/.test(t) &&
      /format\('DROP ROLE IF EXISTS %I/.test(t) &&
      ![...t.matchAll(/`[^`]*`/g)].some((m) => /(CREATE|DROP) ROLE/.test(m[0])),
  );
  exigir(
    "solo-huerfanos-vencidos",
    /rolvaliduntil < now\(\)/.test(t) && /\^carga_tmp_\[0-9a-f\]\{16\}\$/.test(t),
  );
  exigir(
    "verifica-como-quedo",
    /SELECT r\.rolsuper, r\.rolbypassrls, r\.rolcreaterole, r\.rolcreatedb, r\.rolreplication, r\.rolcanlogin/.test(
      t,
    ) && /pg_has_role\(r\.rolname, \$2::text, 'MEMBER'\)/.test(t),
  );
  return problemas;
}

/** Cada violación inyectada: el texto roto tiene que marcar EXACTAMENTE ese código. */
const VIOLACIONES: Array<[string, (t: string) => string]> = [
  [
    "sin-alter-grant-revoke-ni-cambio-de-rol",
    (t) =>
      t.replace(
        "await cliente.query(sentencia);\n    const { rows: estado }",
        "await cliente.query(sentencia);\n    await cliente.query(`ALTER ROLE ${rol} SUPERUSER`);\n    const { rows: estado }",
      ),
  ],
  [
    "sin-alter-grant-revoke-ni-cambio-de-rol",
    (t) =>
      t.replace(
        "const sentencia = rows[0]?.sentencia;",
        "const sentencia = `GRANT pedernal_plataforma TO ${rol}`;",
      ),
  ],
  [
    "sin-alter-grant-revoke-ni-cambio-de-rol",
    (t) =>
      t.replace(
        "const sentencia = rows[0]?.sentencia;",
        'const sentencia = "SET ROLE pedernal_plataforma";',
      ),
  ],
  [
    "sin-otra-ddl",
    (t) =>
      t.replace(
        "await cliente.query(sentencia);\n    const { rows: estado }",
        'await cliente.query("DROP TABLE producto");\n    const { rows: estado }',
      ),
  ],
  [
    "sin-otra-ddl",
    (t) =>
      t.replace(
        "await cliente.query(sentencia);\n    const { rows: estado }",
        'await cliente.query("INSERT INTO producto VALUES (1)");\n    const { rows: estado }',
      ),
  ],
  [
    "un-solo-create-role",
    (t) =>
      t.replace(
        'const sentencia = rows[0]?.sentencia;\n    if (typeof sentencia !== "string") {\n      throw new ErrorDeConfiguracion("no se pudo armar la sentencia que crea el rol");',
        'const otra = \'CREATE ROLE otro\';\n    const sentencia = rows[0]?.sentencia;\n    if (typeof sentencia !== "string") {\n      throw new ErrorDeConfiguracion("no se pudo armar la sentencia que crea el rol");',
      ),
  ],
  ["un-solo-drop-role-y-con-if-exists", (t) => t.replace("DROP ROLE IF EXISTS %I", "DROP ROLE %I")],
  ["sin-poderes-de-mas", (t) => t.replace("NOSUPERUSER", "SUPERUSER")],
  ["sin-poderes-de-mas", (t) => t.replace("NOBYPASSRLS", "BYPASSRLS")],
  ["sin-poderes-de-mas", (t) => t.replace("NOCREATEROLE", "CREATEROLE")],
  ["sin-poderes-de-mas", (t) => t.replace(" NOCREATEDB", "")],
  ["sin-poderes-de-mas", (t) => t.replace(" NOREPLICATION", "")],
  ["sin-poderes-de-mas", (t) => t.replace("IN ROLE %I", "IN ROLE %I WITH ADMIN OPTION")],
  ["vence-solo", (t) => t.replace(" VALID UNTIL %L", "")],
  ["limite-de-conexiones", (t) => t.replace(" CONNECTION LIMIT %s", "")],
  [
    "miembro-solo-de-la-app",
    (t) =>
      t.replace(
        'ROL_DE_LA_APLICACION = "pedernal_app"',
        'ROL_DE_LA_APLICACION = "pedernal_plataforma"',
      ),
  ],
  ["miembro-solo-de-la-app", (t) => t.replace(" IN ROLE %I", "")],
  ["un-solo-in-role", (t) => t.replace("IN ROLE %I", "IN ROLE %I IN ROLE pedernal_plataforma")],
  [
    "borra-solo-la-forma-del-flujo",
    (t) => t.replace("FORMA_DEL_ROL_DE_CARGA.test(rol)", "rol.length > 0"),
  ],
  [
    "sentencias-armadas-en-el-servidor",
    (t) =>
      t.replace(
        "await cliente.query(sentencia);\n    const { rows: estado }",
        "await cliente.query(`CREATE ROLE ${rol}`);\n    const { rows: estado }",
      ),
  ],
  ["solo-huerfanos-vencidos", (t) => t.replace("rolvaliduntil < now()", "true")],
  ["verifica-como-quedo", (t) => t.replace("r.rolsuper, ", "")],
];

describe("rol-efimero-de-carga.ts: la lista exacta de DDL", () => {
  it("cumple todas las propiedades", () => {
    expect(problemasDelAdaptador(ORIGINAL)).toEqual([]);
  });

  describe("violaciones inyectadas: cada una se detecta con su código", () => {
    it.each(VIOLACIONES.map(([codigo, romper], n) => [n, codigo, romper] as const))(
      "#%i «%s»",
      (_n, codigo, romper) => {
        const roto = romper(ORIGINAL);
        expect(roto, "la violación inyectada no cambió el archivo").not.toBe(ORIGINAL);
        expect(problemasDelAdaptador(roto)).toContain(codigo);
      },
    );

    it("cada código que la prueba exige tiene al menos una violación inyectada", () => {
      const cubiertos = new Set(VIOLACIONES.map(([codigo]) => codigo));
      expect([...CODIGOS].filter((c) => !cubiertos.has(c))).toEqual([]);
    });
  });

  it("ningún otro archivo de src/ ni de scripts/ crea o borra roles con este prefijo ni arma DDL de roles", () => {
    const archivos = [
      ...globSync("src/**/*.ts", { cwd: RAIZ }),
      ...globSync("scripts/**/*.ts", { cwd: RAIZ }),
    ].filter((a) => !/\.test\.ts$/.test(a) && a !== RUTA);
    const ofensores = archivos.filter((a) => {
      const t = sinComentarios(readFileSync(join(RAIZ, a), "utf8"));
      return /carga_tmp_%?\w*['"`]?\s*(LOGIN|PASSWORD)|(CREATE|DROP)\s+ROLE[^'"]*carga_tmp/i.test(
        t,
      );
    });
    expect(ofensores).toEqual([]);
  });

  it("el DDL de roles (CREATE/DROP ROLE) solo está en este archivo, en el de preparar roles y en el login de plataforma ya aprobados", () => {
    const archivos = [
      ...globSync("src/**/*.ts", { cwd: RAIZ }),
      ...globSync("scripts/**/*.ts", { cwd: RAIZ }),
    ].filter((a) => !/\.test\.ts$/.test(a));
    const conDdl = archivos
      .filter((a) =>
        /\b(CREATE|DROP)\s+ROLE\b/i.test(sinComentarios(readFileSync(join(RAIZ, a), "utf8"))),
      )
      .sort();
    expect(conDdl).toEqual([RUTA].sort());
  });

  it("solo los comandos de carga (carta y materias primas) y la composición de la consola de plataforma pueden pasar `rolDeSesion`: ni la web, ni un caso de uso, ni una puerta pública (lista exacta de archivos)", () => {
    const archivos = [
      ...globSync("src/**/*.{ts,tsx}", { cwd: RAIZ }),
      ...globSync("scripts/**/*.ts", { cwd: RAIZ }),
      ...globSync("apps/**/*.{ts,tsx}", {
        cwd: RAIZ,
        exclude: (n) => n === "node_modules" || n === ".next",
      }),
    ].filter((a) => !/\.test\.tsx?$/.test(a));
    const quienes = archivos
      .filter((a) => /rolDeSesion/.test(sinComentarios(readFileSync(join(RAIZ, a), "utf8"))))
      .sort();
    expect(quienes).toEqual(
      [
        "scripts/puertos-de-la-carga-de-carta.ts",
        "scripts/puertos-de-la-carga-de-materias-primas.ts",
        "src/adaptadores/postgres/contexto-firmado.ts",
        // H-5a: la consola de plataforma firma con el login de su cadena (lista cerrada de logins: `roles-de-sesion.ts`; la cadena, `conexionDePlataforma`).
        "src/adaptadores/postgres/roles-de-sesion.ts",
        "src/adaptadores/postgres/transacciones.ts",
        "src/composicion/conexiones.ts",
        "src/composicion/entorno-de-plataforma.ts",
      ].sort(),
    );
  });
});
