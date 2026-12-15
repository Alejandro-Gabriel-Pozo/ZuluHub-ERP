import { randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { firmarCarga } from "../../src/adaptadores/postgres/contexto-firmado";
import { ADMIN_DE_PRUEBA, SOPORTE_DE_PRUEBA } from "./admins-de-prueba";
import { crearBaseAparte, crearEmpresaActiva, crearEntornoDePrueba } from "./entorno";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";
import { sufijoUnico } from "./unicos";

/**
 * La migración 0164 (rol de SOLO LECTURA de la consola de plataforma de un cliente con base propia) contra una base real, con el rol real
 * (login temporal) y el contexto firmado. Previene: que el rol de lectura pueda escribir algo, que lea más que `pedernal_plataforma`
 * (o una columna excluida), que sin actor vigente vea filas, que la consola no pueda ni establecer el actor ni leer la guarda de migraciones,
 * que la migración no sea repetible o que su comprobación final deje pasar un privilegio de más. FICHA-HDN-1b §3 y §4.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });

const LECTURA = "pedernal_plataforma_lectura";
const ESCRITURA = "pedernal_plataforma";
const MIGRACION = "0164_rol_de_plataforma_de_lectura.sql";
const REVERSION = "reversiones/0164_revertir_rol_de_plataforma_de_lectura.sql";

/** Lo que el rol de lectura NO ve aunque `pedernal_plataforma` sí (FICHA-HDN-1b §2). Cada exclusión lleva su motivo; agregar una es otra migración. */
const TABLAS_EXCLUIDAS: Readonly<Record<string, string>> = {
  emisor:
    "la consola no la consulta y SOPORTE no ve certificados ni claves; trae el CUIT fiscal del emisor",
  serie_comprobante: "numeración fiscal; sin usos en la consola",
};
const COLUMNAS_EXCLUIDAS: Readonly<Record<string, string>> = {
  "invitacion.token_hash": "material de autenticación; la consola no lo lee",
  "solicitud_de_alta.telefono": "dato personal de un tercero; la consola no lo muestra",
};

/** Las funciones que la consola necesita para establecer el actor y para que las políticas copiadas se evalúen. */
const FUNCIONES_DEL_ACTOR = [
  "public.contexto_firmado()",
  "public.plataforma_actor_vigente()",
  "public.app_actor_plataforma()",
  "public.admin_plataforma_con_rol(text[])",
] as const;

const ahoraEnS = () => Math.floor(Date.now() / 1000);

describe.skipIf(base === null)("0164 rol de plataforma de lectura contra una base real", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let dueno: pg.Client;
  let sql: string;
  let reversion: string;
  const adminDeBaja = randomUUID();
  /** La clave del login del rol de lectura en esta corrida (la da la preparación global: el rol es del clúster). */
  const claveDeLectura = inject("claveDeLectura") ?? "";

  const urlDe = (rol: string, clave: string) => {
    const u = new URL(propia.base.dueno);
    u.username = rol;
    u.password = clave;
    return u.toString();
  };

  /** Token firmado vigente 5 minutos: `u` es el login con el que abre la sesión (la base lo compara con `session_user`). */
  const token = (u: string, actor: string | null) =>
    firmarCarga(propia.base.clave, {
      u,
      e: null,
      t: null,
      p: null,
      i: null,
      x: ahoraEnS() + 300,
      a: actor,
      s: null,
    });

  /** Una sesión del rol real, en una transacción con el contexto firmado dado (o sin contexto), que se deshace al terminar. */
  async function conSesion<T>(
    url: string,
    ctx: string | null,
    uso: (q: pg.Client) => Promise<T>,
    leerYEscribir = false,
  ): Promise<T> {
    const cliente = new pg.Client({ connectionString: url });
    await cliente.connect();
    try {
      await cliente.query("begin");
      // Se fuerza lectura-escritura: lo que frena entonces es el privilegio, no el modo de la transacción.
      if (leerYEscribir) await cliente.query("set transaction read write");
      if (ctx !== null) await cliente.query("select set_config('app.ctx', $1, true)", [ctx]);
      return await uso(cliente);
    } finally {
      await cliente.query("rollback").catch(() => undefined);
      await cliente.end();
    }
  }
  const comoLectura = <T>(
    ctx: string | null,
    uso: (q: pg.Client) => Promise<T>,
    leerYEscribir = false,
  ) => conSesion(urlDe(LECTURA, claveDeLectura), ctx, uso, leerYEscribir);

  /** Corre una sentencia dentro de un savepoint y devuelve el código de error (o `null` si anduvo). */
  async function codigoDe(q: pg.Client, texto: string, parametros: unknown[] = []) {
    await q.query("savepoint s");
    try {
      await q.query(texto, parametros);
      await q.query("release savepoint s");
      return null;
    } catch (error) {
      await q.query("rollback to savepoint s");
      return (error as { code?: string }).code ?? "?";
    }
  }
  async function contar(q: pg.Client, tabla: string): Promise<number> {
    const r = await q.query<{ n: number }>(
      `select count(*)::int as n from public.${pg.escapeIdentifier(tabla)}`,
    );
    return r.rows[0]?.n ?? -1;
  }

  /** Las tablas de `public` de las que `rol` lee al menos una columna. */
  const tablasLegiblesPor = async (rol: string) =>
    (
      await dueno.query<{ tabla: string }>(
        `select distinct c.relname as tabla
           from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
          where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
            and has_column_privilege($1, c.oid, a.attnum, 'SELECT') order by 1`,
        [rol],
      )
    ).rows.map((f) => f.tabla);
  /** Las tablas copiadas del rol de escritura: todas las que lee el de lectura salvo `migracion` (sin RLS ni actor: solo la columna `nombre`). */
  const tablasCopiadas = async () =>
    (await tablasLegiblesPor(LECTURA)).filter((t) => t !== "migracion");
  /** Las columnas `tabla.columna` de `public` que `rol` puede leer. */
  const columnasLegiblesPor = async (rol: string, cliente: pg.Client = dueno) =>
    (
      await cliente.query<{ columna: string }>(
        `select c.relname || '.' || a.attname as columna
           from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
          where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
            and has_column_privilege($1, c.oid, a.attnum, 'SELECT') order by 1`,
        [rol],
      )
    ).rows.map((f) => f.columna);

  /** Las columnas que el rol de escritura lee y el de lectura no, y no están en las exclusiones declaradas: tiene que dar vacío. */
  async function derivaDeLectura(cliente: pg.Client): Promise<string[]> {
    const escritura = await columnasLegiblesPor(ESCRITURA, cliente);
    const lectura = new Set(await columnasLegiblesPor(LECTURA, cliente));
    return escritura.filter((col) => {
      if (lectura.has(col)) return false;
      const [tabla = ""] = col.split(".");
      return !(tabla in TABLAS_EXCLUIDAS) && !(col in COLUMNAS_EXCLUIDAS);
    });
  }

  /** Foto del rol de lectura en ESTA base: atributos, topes, concesiones por tabla, columna y función, y sus políticas. */
  async function fotoDeLectura(cliente: pg.Client = dueno) {
    const rol = await cliente.query(
      `select rolcanlogin, rolsuper, rolbypassrls, rolcreatedb, rolcreaterole, rolreplication, rolinherit,
              (select array_agg(c order by c) from pg_db_role_setting s, unnest(s.setconfig) c where s.setrole = r.oid and s.setdatabase = 0) as topes
         from pg_roles r where rolname = $1`,
      [LECTURA],
    );
    return {
      rol: rol.rows,
      columnas: await columnasLegiblesPor(LECTURA, cliente),
      funciones: (
        await cliente.query(
          `select p.oid::regprocedure::text as f from pg_proc p where p.pronamespace = 'public'::regnamespace
              and has_function_privilege($1, p.oid, 'EXECUTE') and not has_function_privilege('public', p.oid, 'EXECUTE') order by 1`,
          [LECTURA],
        )
      ).rows,
      politicas: (
        await cliente.query(
          `select tablename, policyname, permissive, cmd, roles::text, qual from pg_policies
            where schemaname = 'public' and $1 = any(roles) order by 1, 2`,
          [LECTURA],
        )
      ).rows,
    };
  }
  /** Foto del rol de escritura (tiene que quedar idéntica antes y después de migrar y de revertir). */
  async function fotoDeEscritura(cliente: pg.Client) {
    return {
      columnas: await columnasLegiblesPor(ESCRITURA, cliente),
      privilegios: (
        await cliente.query(
          `select c.relname, a.attname,
                  has_column_privilege($1, c.oid, a.attnum, 'INSERT') as i, has_column_privilege($1, c.oid, a.attnum, 'UPDATE') as u
             from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
            where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') order by 1, 2`,
          [ESCRITURA],
        )
      ).rows,
      politicas: (
        await cliente.query(
          `select tablename, policyname, permissive, cmd, roles::text, qual, with_check from pg_policies
            where schemaname = 'public' and $1 = any(roles) order by 1, 2`,
          [ESCRITURA],
        )
      ).rows,
      rol: (await cliente.query("select * from pg_roles where rolname = $1", [ESCRITURA])).rows,
    };
  }

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    sql = await readFile(join(CARPETA_DE_MIGRACIONES, MIGRACION), "utf8");
    reversion = await readFile(join(CARPETA_DE_MIGRACIONES, REVERSION), "utf8");
    // Datos en las tablas que la plataforma lee: así «el mismo conteo» y «cero filas sin actor» no se cumplen por vacío.
    const entorno = crearEntornoDePrueba(propia.base);
    await crearEmpresaActiva(entorno);
    await dueno.query(
      `insert into admin_plataforma (id, email, rol, activo) values ($1, $2, 'ADMIN', false)`,
      [adminDeBaja, `baja-${sufijoUnico()}@prueba.test`],
    );
    await dueno.query(
      `insert into auditoria_plataforma (actor, accion, entidad, entidad_id) values ($1, 'PRUEBA', 'tenant', 'x')`,
      [ADMIN_DE_PRUEBA],
    );
  });
  afterAll(async () => {
    if (base === null) return;
    await dueno.end();
    await propia.destruir();
  });

  it("5. el rol nace sin login (la migración nunca lo da), sin poderes y con los topes de plataforma más «solo lectura» por defecto", async () => {
    // El rol del clúster ya tiene el login de la corrida: se corre el bloque de creación de la migración con OTRO nombre y se mira cómo nace.
    const pieza = sql.split("DO $$").find((b) => b.includes("CREATE ROLE %I NOLOGIN")) ?? "";
    expect(pieza).not.toBe("");
    const bloque = `DO $$${pieza.slice(0, pieza.indexOf("\n$$;"))}\n$$;`;
    const temporal = `pedernal_pl_prueba_${randomBytes(8).toString("hex")}`;
    const topesDe = (rol: string) =>
      dueno
        .query<{ topes: string[] | null }>(
          `select array_agg(c order by c) as topes from pg_db_role_setting s, unnest(s.setconfig) c, pg_roles r
            where s.setrole = r.oid and r.rolname = $1 and s.setdatabase = 0`,
          [rol],
        )
        .then((r) => r.rows[0]?.topes);
    try {
      await dueno.query(bloque.replaceAll(LECTURA, temporal));
      const { rows: nacido } = await dueno.query<{ rolcanlogin: boolean }>(
        "select rolcanlogin from pg_roles where rolname = $1",
        [temporal],
      );
      expect(nacido[0]?.rolcanlogin).toBe(false);
      expect(await topesDe(temporal)).toEqual(await topesDe(LECTURA));
    } finally {
      await dueno.query(`drop owned by ${pg.escapeIdentifier(temporal)}`).catch(() => undefined);
      await dueno.query(`drop role if exists ${pg.escapeIdentifier(temporal)}`);
    }
    // Y el SQL (sin sus comentarios) no contiene ningún LOGIN que no sea el de «NOLOGIN».
    const sinComentarios = sql
      .split("\n")
      .filter((l) => !l.trim().startsWith("--"))
      .join("\n");
    expect(sinComentarios.replaceAll("NOLOGIN", "").toUpperCase()).not.toMatch(/\bLOGIN\b/);
    const { rows } = await dueno.query<{ rolname: string; topes: string[] | null }>(
      `select rolname, rolsuper, rolbypassrls, rolcreatedb, rolcreaterole, rolreplication, rolinherit,
              (select array_agg(c order by c) from pg_db_role_setting s, unnest(s.setconfig) c where s.setrole = r.oid and s.setdatabase = 0) as topes
         from pg_roles r where rolname = any($1) order by rolname`,
      [[LECTURA, ESCRITURA]],
    );
    const lectura = rows.find((r) => r.rolname === LECTURA);
    const escritura = rows.find((r) => r.rolname === ESCRITURA);
    expect(lectura).toMatchObject({
      rolsuper: false,
      rolbypassrls: false,
      rolcreatedb: false,
      rolcreaterole: false,
      rolreplication: false,
      rolinherit: false,
    });
    expect(lectura?.topes).toEqual(
      [...(escritura?.topes ?? []), "default_transaction_read_only=on"].sort(),
    );
    const { rows: miembros } = await dueno.query(
      "select 1 from pg_auth_members m join pg_roles r on r.oid = m.member where r.rolname = $1",
      [LECTURA],
    );
    expect(miembros).toHaveLength(0);
  });

  it("1. solo SELECT: INSERT, UPDATE, DELETE y TRUNCATE sobre cada tabla copiada fallan con «permission denied», aun con READ WRITE", async () => {
    const tablas = await tablasLegiblesPor(LECTURA);
    expect(tablas.length).toBeGreaterThan(25);
    // Sin pedir lectura-escritura la base ya la impone: la transacción nace de solo lectura.
    await comoLectura(null, async (q) => {
      expect((await q.query("show transaction_read_only")).rows[0]).toEqual({
        transaction_read_only: "on",
      });
      expect((await q.query("show default_transaction_read_only")).rows[0]).toEqual({
        default_transaction_read_only: "on",
      });
      expect(await codigoDe(q, "update public.empresa set cuit = cuit")).toBe("25006");
    });
    await comoLectura(
      token(LECTURA, ADMIN_DE_PRUEBA),
      async (q) => {
        for (const tabla of tablas) {
          const objeto = `public.${pg.escapeIdentifier(tabla)}`;
          const columna = (
            await dueno.query<{ a: string }>(
              "select attname as a from pg_attribute where attrelid = $1::regclass and attnum > 0 and not attisdropped and attidentity = '' and attgenerated = '' order by attnum limit 1",
              [objeto],
            )
          ).rows[0]!.a;
          const c = pg.escapeIdentifier(columna);
          expect(await codigoDe(q, `insert into ${objeto} default values`), `INSERT ${tabla}`).toBe(
            "42501",
          );
          expect(await codigoDe(q, `update ${objeto} set ${c} = ${c}`), `UPDATE ${tabla}`).toBe(
            "42501",
          );
          expect(await codigoDe(q, `delete from ${objeto}`), `DELETE ${tabla}`).toBe("42501");
          expect(await codigoDe(q, `truncate ${objeto}`), `TRUNCATE ${tabla}`).toBe("42501");
        }
      },
      true,
    );
    // Tampoco puede crear objetos en `public`.
    await comoLectura(
      null,
      async (q) => {
        expect(await codigoDe(q, "create table public.x_de_lectura (id int)")).toBe("42501");
      },
      true,
    );
  });

  it("2. lee lo mismo que pedernal_plataforma, menos lo excluido: nunca más", async () => {
    const lectura = await columnasLegiblesPor(LECTURA);
    const escritura = new Set(await columnasLegiblesPor(ESCRITURA));
    expect(lectura.length).toBeGreaterThan(100);
    // Lo único que el rol de lectura lee y el de escritura no: el nombre de la última migración, para la guarda «En mantenimiento».
    expect(lectura.filter((c) => !escritura.has(c))).toEqual(["migracion.nombre"]);
    // Exactamente lo de escritura menos lo excluido (nada de menos: la consola no queda ciega sin que se decida).
    expect(await derivaDeLectura(dueno)).toEqual([]);
    for (const tabla of Object.keys(TABLAS_EXCLUIDAS)) {
      expect(
        lectura.filter((c) => c.startsWith(`${tabla}.`)),
        tabla,
      ).toEqual([]);
      expect(
        [...escritura].some((c) => c.startsWith(`${tabla}.`)),
        `${tabla} es legible por escritura (si no, la exclusión sobra)`,
      ).toBe(true);
    }
    for (const columna of Object.keys(COLUMNAS_EXCLUIDAS)) {
      expect(lectura, columna).not.toContain(columna);
      expect(
        escritura.has(columna),
        `${columna} es legible por escritura (si no, la exclusión sobra)`,
      ).toBe(true);
    }
    // Lo que la consola necesita sí está.
    expect(lectura).toEqual(
      expect.arrayContaining([
        "empresa.cuit",
        "empresa.razon_social",
        "invitacion.email",
        "persona.email",
        "admin_plataforma.id",
      ]),
    );
    // Ninguna tabla operativa (ventas, caja, stock, clientes): igual que el rol de escritura.
    const operativas = [
      "comprobante",
      "caja",
      "cobro",
      "movimiento_caja",
      "sucursal",
      "auditoria_empresa",
    ];
    expect(lectura.filter((c) => operativas.some((t) => c.startsWith(`${t}.`)))).toEqual([]);
    // Cada exclusión de esta prueba es la que declara el SQL (una sola lista, dos lugares que se comparan).
    const declaradas = (nombre: string) =>
      [
        ...(
          new RegExp(`${nombre} constant text\\[\\] := ARRAY\\[([^\\]]*)\\]`).exec(sql)?.[1] ?? ""
        ).matchAll(/'([^']+)'/g),
      ].map((m) => m[1]);
    expect(declaradas("tablas_excluidas").sort()).toEqual(Object.keys(TABLAS_EXCLUIDAS).sort());
    expect(declaradas("columnas_excluidas").sort()).toEqual(Object.keys(COLUMNAS_EXCLUIDAS).sort());
  });

  it("3. actor: con el contexto firmado de un admin vigente lee; sin contexto, sin actor, con token vencido o de otro rol, cero filas; con un actor que no es vigente ve lo mismo que pedernal_plataforma (que solo exige «actor no nulo» en dos tablas)", async () => {
    const tablas = await tablasCopiadas();
    const vencido = firmarCarga(propia.base.clave, {
      u: LECTURA,
      e: null,
      t: null,
      p: null,
      i: null,
      x: ahoraEnS() - 10,
      a: ADMIN_DE_PRUEBA,
      s: null,
    });
    const conteos = async (q: pg.Client) => {
      const r: Record<string, number> = {};
      for (const tabla of tablas) r[tabla] = await contar(q, tabla);
      return r;
    };
    const sinNada = Object.fromEntries(tablas.map((t) => [t, 0]));
    const sinActor: [string, string | null][] = [
      ["sin contexto", null],
      ["sin actor en el token", token(LECTURA, null)],
      ["token firmado para otro rol", token(ESCRITURA, ADMIN_DE_PRUEBA)],
      ["token vencido", vencido],
    ];
    for (const [nombre, ctx] of sinActor) {
      expect(await comoLectura(ctx, conteos), nombre).toEqual(sinNada);
    }
    // Un actor que existe en el token pero no es un administrador vigente (dado de baja o desconocido): las políticas RESTRICTIVAS de cada tabla
    // lo frenan. Las dos únicas tablas cuyas políticas de 0004 piden «hay actor» y no «actor vigente» (`admin_plataforma` e `idempotencia_plataforma`)
    // se ven igual que con `pedernal_plataforma`: la copia es fiel y no abre nada nuevo.
    for (const [nombre, actor] of [
      ["admin dado de baja", adminDeBaja],
      ["id desconocido", randomUUID()],
    ] as const) {
      const deLectura = await comoLectura(token(LECTURA, actor), conteos);
      const deEscritura = await conSesion(propia.base.plataforma, token(ESCRITURA, actor), conteos);
      expect(deLectura, nombre).toEqual(deEscritura);
      expect(
        Object.entries(deLectura)
          .filter(([, n]) => n > 0)
          .map(([t]) => t)
          .sort(),
        nombre,
      ).toEqual(["admin_plataforma"]);
    }
    await comoLectura(token(LECTURA, ADMIN_DE_PRUEBA), async (q) => {
      expect(await contar(q, "admin_plataforma")).toBeGreaterThanOrEqual(3);
      expect(await contar(q, "empresa")).toBeGreaterThanOrEqual(1);
      expect(await contar(q, "marca")).toBeGreaterThanOrEqual(1);
      expect(await contar(q, "auditoria_plataforma")).toBeGreaterThanOrEqual(1);
    });
  });

  it("9. mismo conteo que el rol de escritura, tabla por tabla, con ADMIN y con SOPORTE; sin actor o con actor inactivo, cero filas; INSERT/UPDATE/DELETE y checksum denegados; la guarda de migraciones anda", async () => {
    const tablas = await tablasCopiadas();
    for (const actor of [ADMIN_DE_PRUEBA, SOPORTE_DE_PRUEBA]) {
      const deEscritura = await conSesion(
        propia.base.plataforma,
        token(ESCRITURA, actor),
        async (q) => {
          const resultado: Record<string, number> = {};
          for (const tabla of tablas) resultado[tabla] = await contar(q, tabla);
          return resultado;
        },
      );
      const deLectura = await comoLectura(token(LECTURA, actor), async (q) => {
        const resultado: Record<string, number> = {};
        for (const tabla of tablas) resultado[tabla] = await contar(q, tabla);
        return resultado;
      });
      expect(deLectura).toEqual(deEscritura);
      expect(Object.values(deLectura).some((n) => n > 0)).toBe(true);
    }
    await comoLectura(null, async (q) => {
      for (const tabla of tablas) expect(await contar(q, tabla), `sin actor: ${tabla}`).toBe(0);
    });
    // Con un actor dado de baja: las mismas filas que ve `pedernal_plataforma` con ese token (nada más), y nada en las tablas con actor vigente.
    const conteosDeBaja = async (q: pg.Client) => {
      const r: Record<string, number> = {};
      for (const tabla of tablas) r[tabla] = await contar(q, tabla);
      return r;
    };
    const deBajaLectura = await comoLectura(token(LECTURA, adminDeBaja), conteosDeBaja);
    expect(deBajaLectura).toEqual(
      await conSesion(propia.base.plataforma, token(ESCRITURA, adminDeBaja), conteosDeBaja),
    );
    for (const [tabla, n] of Object.entries(deBajaLectura)) {
      if (tabla !== "admin_plataforma") expect(n, `inactivo: ${tabla}`).toBe(0);
    }
    await comoLectura(
      token(LECTURA, ADMIN_DE_PRUEBA),
      async (q) => {
        expect(
          await codigoDe(
            q,
            "insert into admin_plataforma (id, email, rol) values (gen_random_uuid(), 'x@y.test', 'ADMIN')",
          ),
        ).toBe("42501");
        expect(await codigoDe(q, "update admin_plataforma set activo = false")).toBe("42501");
        expect(await codigoDe(q, "delete from admin_plataforma")).toBe("42501");
        expect(await codigoDe(q, "select checksum from migracion")).toBe("42501");
        expect(await codigoDe(q, "select * from migracion")).toBe("42501");
        const ultima = await q.query<{ nombre: string }>(
          "select nombre from migracion order by nombre desc limit 1",
        );
        expect(ultima.rows[0]?.nombre).toMatch(/^\d{4}_.+\.sql$/);
      },
      true,
    );
  });

  it("8. consola utilizable: ejecuta las cuatro funciones del actor y ninguna otra SECURITY DEFINER; lee migracion.nombre y nunca checksum ni aplicada_en", async () => {
    for (const f of FUNCIONES_DEL_ACTOR) {
      const { rows } = await dueno.query<{ puede: boolean }>(
        "select has_function_privilege($1, $2::regprocedure, 'EXECUTE') as puede",
        [LECTURA, f],
      );
      expect(rows[0]?.puede, f).toBe(true);
    }
    const { rows: secdef } = await dueno.query<{ f: string }>(
      `select p.oid::regprocedure::text as f from pg_proc p
        where p.pronamespace = 'public'::regnamespace and p.prosecdef and has_function_privilege($1, p.oid, 'EXECUTE')`,
      [LECTURA],
    );
    expect(secdef.map((r) => r.f)).toEqual(["contexto_firmado()"]);
    // Las funciones que el rol de escritura no puede ejecutar, el de lectura tampoco (solo se le dan las del actor).
    const { rows: deMas } = await dueno.query<{ f: string }>(
      `select p.oid::regprocedure::text as f from pg_proc p
        where p.pronamespace = 'public'::regnamespace
          and has_function_privilege($1, p.oid, 'EXECUTE') and not has_function_privilege($2, p.oid, 'EXECUTE')`,
      [LECTURA, ESCRITURA],
    );
    expect(deMas).toEqual([]);
    expect(
      (
        await dueno.query<{ p: boolean }>(
          "select has_schema_privilege($1, 'public', 'CREATE') as p",
          [LECTURA],
        )
      ).rows[0]?.p,
    ).toBe(false);
    for (const columna of ["nombre", "checksum", "aplicada_en"]) {
      const { rows } = await dueno.query<{ p: boolean }>(
        "select has_column_privilege($1, 'public.migracion', $2, 'SELECT') as p",
        [LECTURA, columna],
      );
      expect(rows[0]?.p, columna).toBe(columna === "nombre");
    }
    // Con el contexto firmado: la consola establece el actor y lee `empresa`, `plan` y `admin_plataforma`.
    await comoLectura(token(LECTURA, ADMIN_DE_PRUEBA), async (q) => {
      expect((await q.query("select app_actor_plataforma() as a")).rows[0]).toEqual({
        a: ADMIN_DE_PRUEBA,
      });
      expect((await q.query("select plataforma_actor_vigente() as v")).rows[0]).toEqual({
        v: true,
      });
      expect(
        (await q.query("select admin_plataforma_con_rol(array['ADMIN']) as v")).rows[0],
      ).toEqual({ v: true });
      expect(await contar(q, "empresa")).toBeGreaterThan(0);
    });
    await comoLectura(null, async (q) => {
      expect((await q.query("select contexto_firmado() is null as vacio")).rows[0]).toEqual({
        vacio: true,
      });
      expect(await contar(q, "empresa")).toBe(0);
    });
  });

  it("4. deriva: si pedernal_plataforma gana un SELECT que el de lectura no tiene y no está excluido, la prueba lo ve (violación inyectada)", async () => {
    expect(await derivaDeLectura(dueno)).toEqual([]);
    const aparte = await crearBaseAparte(base!);
    const cliente = new pg.Client({ connectionString: aparte.base.dueno });
    await cliente.connect();
    try {
      await cliente.query("grant select (checksum) on public.migracion to pedernal_plataforma");
      expect(await derivaDeLectura(cliente)).toEqual(["migracion.checksum"]);
      await cliente.query("revoke select (checksum) on public.migracion from pedernal_plataforma");
      expect(await derivaDeLectura(cliente)).toEqual([]);
    } finally {
      await cliente.end();
      await aparte.destruir();
    }
    // Cada exclusión tiene su motivo.
    for (const motivo of [
      ...Object.values(TABLAS_EXCLUIDAS),
      ...Object.values(COLUMNAS_EXCLUIDAS),
    ]) {
      expect(motivo.length).toBeGreaterThan(10);
    }
  });

  it("6. repetirla no cambia nada: atributos, topes, concesiones, funciones y políticas del rol de lectura, y el rol de escritura intacto", async () => {
    const antes = await fotoDeLectura();
    const escrituraAntes = await fotoDeEscritura(dueno);
    expect(antes.politicas.length).toBeGreaterThan(40);
    await dueno.query(sql);
    await dueno.query(sql);
    const despues = await fotoDeLectura();
    expect(despues.politicas).toEqual(antes.politicas);
    expect(despues.columnas).toEqual(antes.columnas);
    expect(despues.funciones).toEqual(antes.funciones);
    expect({ ...despues.rol[0], rolcanlogin: undefined }).toEqual({
      ...antes.rol[0],
      rolcanlogin: undefined,
    });
    expect(await fotoDeEscritura(dueno)).toEqual(escrituraAntes);
  });

  it("la comprobación final falla (55000) si se inyecta un privilegio de más, y deja todo como estaba", async () => {
    const aparte = await crearBaseAparte(base!);
    const cliente = new pg.Client({ connectionString: aparte.base.dueno });
    await cliente.connect();
    // La migración exige que el rol no tenga login: se mira cada caso con el rol como nace.
    try {
      const casos: [string, string, string][] = [
        [
          "INSERT de más",
          "grant insert on public.empresa to pedernal_plataforma_lectura",
          "revoke insert on public.empresa from pedernal_plataforma_lectura",
        ],
        [
          "UPDATE de columna de más",
          "grant update (razon_social) on public.empresa to pedernal_plataforma_lectura",
          "revoke update (razon_social) on public.empresa from pedernal_plataforma_lectura",
        ],
        [
          "TRUNCATE de más",
          "grant truncate on public.empresa to pedernal_plataforma_lectura",
          "revoke truncate on public.empresa from pedernal_plataforma_lectura",
        ],
        [
          "token_hash legible",
          "grant select (token_hash) on public.invitacion to pedernal_plataforma_lectura",
          "revoke select (token_hash) on public.invitacion from pedernal_plataforma_lectura",
        ],
        [
          "checksum legible",
          "grant select (checksum) on public.migracion to pedernal_plataforma_lectura",
          "revoke select (checksum) on public.migracion from pedernal_plataforma_lectura",
        ],
        [
          "emisor legible",
          "grant select on public.emisor to pedernal_plataforma_lectura",
          "revoke select on public.emisor from pedernal_plataforma_lectura",
        ],
        [
          "CREATE en public",
          "grant create on schema public to pedernal_plataforma_lectura",
          "revoke create on schema public from pedernal_plataforma_lectura",
        ],
        [
          "otra SECURITY DEFINER ejecutable",
          "create function public.x_secdef() returns int language sql security definer as 'select 1'; grant execute on function public.x_secdef() to pedernal_plataforma_lectura",
          "drop function public.x_secdef()",
        ],
      ];
      for (const [nombre, inyectar, deshacer] of casos) {
        await cliente.query(inyectar);
        await expect(cliente.query(sql), nombre).rejects.toMatchObject({ code: "55000" });
        await cliente.query(deshacer);
      }
      // Limpio otra vez: la migración vuelve a pasar.
      await expect(cliente.query(sql)).resolves.toBeDefined();
    } finally {
      await cliente.end();
      await aparte.destruir();
    }
  });

  it("frena sin crear nada si falta lo que necesita (las funciones del actor) o si el nombre de una política copiada no entra en 63 caracteres", async () => {
    const aparte = await crearBaseAparte(base!);
    const cliente = new pg.Client({ connectionString: aparte.base.dueno });
    await cliente.connect();
    try {
      const largo = `politica_de_prueba_${"x".repeat(40)}`;
      await cliente.query(
        `create policy ${largo} on public.empresa as permissive for select to pedernal_plataforma using (true)`,
      );
      const falla = await cliente.query(sql).then(
        () => null,
        (error: unknown) => error as { code?: string; message?: string },
      );
      expect(falla?.code).toBe("55000");
      expect(falla?.message).toContain("63 caracteres");
      await cliente.query(`drop policy ${largo} on public.empresa`);
      await cliente.query(
        "alter function public.plataforma_actor_vigente() rename to plataforma_actor_vigente_x",
      );
      const fallaDeFuncion = await cliente.query(sql).then(
        () => null,
        (error: unknown) => error as { code?: string; message?: string },
      );
      expect(fallaDeFuncion?.code).toBe("55000");
      expect(fallaDeFuncion?.message).toContain("0164 requiere");
    } finally {
      await cliente.end();
      await aparte.destruir();
    }
  });

  it("7. reversión: corre (también repetida), el rol queda sin nada en esta base, pedernal_plataforma queda idéntico y se puede volver a aplicar", async () => {
    const aparte = await crearBaseAparte(base!);
    const cliente = new pg.Client({ connectionString: aparte.base.dueno });
    await cliente.connect();
    const revertir = async () => {
      await cliente.query("begin");
      await cliente.query(reversion);
      await cliente.query("commit");
    };
    const filaDeRegistro = async () =>
      (await cliente.query("select 1 from migracion where nombre = $1", [MIGRACION])).rowCount;
    try {
      const escrituraAntes = await fotoDeEscritura(cliente);
      const conLectura = await fotoDeLectura(cliente);
      expect(conLectura.politicas.length).toBeGreaterThan(40);
      expect(await filaDeRegistro()).toBe(1);
      await revertir();
      // Esta base queda sin nada del rol; el rol sigue (la base compartida de las pruebas todavía depende de él).
      const sinLectura = await fotoDeLectura(cliente);
      expect(sinLectura.politicas).toEqual([]);
      expect(sinLectura.columnas).toEqual([]);
      expect(sinLectura.funciones).toEqual([]);
      expect(await fotoDeEscritura(cliente)).toEqual(escrituraAntes);
      expect(await filaDeRegistro()).toBe(0);
      await revertir();
      expect(await fotoDeEscritura(cliente)).toEqual(escrituraAntes);
      await cliente.query(sql);
      expect(await fotoDeLectura(cliente)).toEqual(conLectura);
    } finally {
      await cliente.end();
      await aparte.destruir();
    }
  });
});
