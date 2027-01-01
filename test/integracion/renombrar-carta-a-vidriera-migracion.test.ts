import { randomBytes, randomUUID } from "node:crypto";
import { copyFile, mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { aplicarMigraciones } from "../../src/adaptadores/postgres/migraciones";
import type { BaseDePruebas } from "./global";
import { OPCIONES_DE_BASE, fijarLaZonaDeLaBase } from "./opciones-de-base";

/**
 * 0365 (los nombres internos «carta» pasan a «vidriera») contra una base real con datos en cada tabla y columna que cambia de nombre. La migración solo renombra: se prueba que ida y vuelta no cambia ni un valor de
 * ninguna columna, que la reversión deja el esquema IGUAL al de una base que nunca tuvo 0365 (tablas, columnas, restricciones, índices, disparadores, políticas, funciones y privilegios), y que se puede volver a aplicar.
 * Previene: perder datos o privilegios al renombrar, y dejar una función que todavía nombre lo viejo (fallaría recién al usarla).
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000, hookTimeout: 300_000 });
const CARPETA_DE_MIGRACIONES = fileURLToPath(new URL("../../migraciones", import.meta.url));

/** Una base descartable vacía. Propia de esta prueba: solo necesita las migraciones, no el entorno de la aplicación. */
async function baseVacia(deLaCorrida: BaseDePruebas) {
  const nombre = `pedernal_it_${randomBytes(8).toString("hex")}`;
  const admin = new pg.Client({ connectionString: deLaCorrida.admin });
  await admin.connect();
  await admin.query(`CREATE DATABASE ${nombre} ${OPCIONES_DE_BASE}`);
  await fijarLaZonaDeLaBase(admin, nombre);
  const dueno = new URL(deLaCorrida.dueno);
  dueno.pathname = `/${nombre}`;
  return {
    url: dueno.toString(),
    destruir: async () => {
      await admin.query(`DROP DATABASE IF EXISTS ${nombre} WITH (FORCE)`);
      await admin.end();
    },
  };
}
const NOMBRE = "0365_renombrar_carta_a_vidriera.sql";
const REVERSION = "reversiones/0365_revertir_renombrar_carta_a_vidriera.sql";

const NOMBRES_VIEJOS =
  "identidad_de_carta_empresa|lugar_en_carta|conjunto_en_la_carta|seccion_de_carta|carta_publica|descripcion_en_carta|se_muestra_en_carta|agrupar_en_carta|forma_en_la_carta|fuera_de_carta";

/** El esquema entero como texto, sin identificadores internos: dos bases iguales dan exactamente las mismas líneas. */
const ESQUEMA = `
  select 'columna ' || c.relname || '.' || a.attnum || ' ' || a.attname || ' ' || format_type(a.atttypid, a.atttypmod) || ' ' || a.attnotnull || ' ' || coalesce(pg_get_expr(d.adbin, d.adrelid), '') || ' ' || coalesce(a.attacl::text, '') as linea
    from pg_attribute a join pg_class c on c.oid = a.attrelid left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
   where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and a.attnum > 0 and not a.attisdropped
  union all select 'tabla ' || relname || ' ' || relrowsecurity || relforcerowsecurity || ' ' || coalesce(relacl::text, '') from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r'
  union all select 'restriccion ' || conrelid::regclass::text || ' ' || conname || ' ' || pg_get_constraintdef(oid) from pg_constraint where connamespace = 'public'::regnamespace and conrelid <> 0
  union all select 'indice ' || indexname || ' ' || indexdef from pg_indexes where schemaname = 'public'
  union all select 'disparador ' || pg_get_triggerdef(oid) from pg_trigger where not tgisinternal
  union all select 'politica ' || tablename || ' ' || policyname || ' ' || permissive || ' ' || roles::text || ' ' || cmd || ' ' || coalesce(qual, '') || ' ' || coalesce(with_check, '') from pg_policies where schemaname = 'public'
  union all select 'funcion ' || pg_get_functiondef(oid) || ' ' || coalesce(proacl::text, '') from pg_proc where pronamespace = 'public'::regnamespace and prokind = 'f'
     and not exists (select 1 from pg_depend where objid = pg_proc.oid and deptype = 'e')
  order by 1`;

/** Los nombres nuevos, a partir de los viejos: lo único que 0365 puede cambiarle a una función. */
const conNombresDeVidriera = (texto: string): string =>
  texto.replace(new RegExp(NOMBRES_VIEJOS, "g"), (viejo) =>
    viejo === "identidad_de_carta_empresa"
      ? "identidad_de_vidriera_de_empresa"
      : viejo.replace("carta", "vidriera"),
  );

/** Nombre con argumentos y cuerpo de cada función propia de `public`. */
const CUERPOS = `select proname || '(' || pg_get_function_identity_arguments(oid) || ')' as funcion, prosrc from pg_proc
  where pronamespace = 'public'::regnamespace and not exists (select 1 from pg_depend where objid = pg_proc.oid and deptype = 'e')`;

const cuerposDe = async (cliente: pg.Client) =>
  (await cliente.query<{ funcion: string; prosrc: string }>(CUERPOS)).rows;

describe.skipIf(base === null)("migración 0365: de «carta» a «vidriera»", () => {
  let aparte: Awaited<ReturnType<typeof baseVacia>>;
  let dueno: pg.Client;
  let sinMigrar: Awaited<ReturnType<typeof baseVacia>>;
  let carpetaPrevia: string;
  /** El esquema de una base que nunca tuvo 0365. */
  let esquemaPrevio: string[];
  /** Los cuerpos de las funciones antes de 0365. */
  let cuerposPrevios: Awaited<ReturnType<typeof cuerposDe>>;

  const esquemaDe = async (cliente: pg.Client) =>
    (await cliente.query<{ linea: string }>(ESQUEMA)).rows.map((f) => f.linea);

  /** Por tabla (en el orden de su columna, sin nombres): un resumen de cada columna, con su cuenta de filas. */
  const datos = async (): Promise<Record<string, string>> => {
    const { rows: columnas } = await dueno.query<{
      oid: string;
      tabla: string;
      columna: string;
      numero: number;
    }>(
      `select c.oid::text as oid, quote_ident(c.relname) as tabla, quote_ident(a.attname) as columna, a.attnum as numero
         from pg_attribute a join pg_class c on c.oid = a.attrelid
        where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relname <> 'migracion' and a.attnum > 0 and not a.attisdropped`,
    );
    const resumen: Record<string, string> = {};
    for (const col of columnas) {
      const { rows } = await dueno.query<{ r: string }>(
        `select count(*) || ':' || count(${col.columna}) || ':' || md5(coalesce(string_agg(coalesce(${col.columna}::text, '∅'), '|' order by coalesce(${col.columna}::text, '∅')), '')) as r from ${col.tabla}`,
      );
      // La clave es el oid de la tabla y el número de columna: no cambian al renombrar.
      resumen[`${col.oid}.${col.numero}`] = rows[0]?.r as string;
    }
    return resumen;
  };

  const revertir = async () => {
    await dueno.query(await readFile(join(CARPETA_DE_MIGRACIONES, REVERSION), "utf8"));
  };
  /** Las migraciones hasta 0365 inclusive: las posteriores no son de esta prueba y, ya aplicadas, no dejarían volver a aplicar 0365. */
  let carpetaHasta: string;
  const migrar = async () => aplicarMigraciones(aparte.url, carpetaHasta);

  beforeAll(async () => {
    aparte = await baseVacia(base as BaseDePruebas);
    carpetaHasta = await mkdtemp(join(tmpdir(), "pedernal-mig-hasta-0365-"));
    for (const archivo of await readdir(CARPETA_DE_MIGRACIONES))
      if (/^\d{4}_.*\.sql$/.test(archivo) ? archivo <= NOMBRE : archivo.endsWith(".json"))
        await copyFile(join(CARPETA_DE_MIGRACIONES, archivo), join(carpetaHasta, archivo));
    await aplicarMigraciones(aparte.url, carpetaHasta);
    dueno = new pg.Client({ connectionString: aparte.url });
    await dueno.connect();
    // Una fila en cada tabla y columna que cambia de nombre, con SQL directo y sin disparadores ni claves foráneas: acá interesa que el valor viaje, no cómo se creó.
    const q = (sql: string, p: unknown[] = []) => dueno.query(sql, p);
    await q("set session_replication_role = replica");
    const [empresa, sucursal, persona, seccion, producto, combo] = Array.from({ length: 6 }, () =>
      randomUUID(),
    );
    await q(
      "insert into seccion_de_vidriera (id, empresa_id, nombre, nombre_clave, orden) values ($1, $2, 'Postres', 'postres', 1)",
      [seccion, empresa],
    );
    await q(
      `insert into producto (id, empresa_id, nombre, nombre_clave, tipo, clase_de_uso, unidad_base_id, dimension, unidad_de_venta_id, paso_minimo, alicuota_iva, falta_completar, activo,
                             seccion_de_vidriera_id, descripcion_en_vidriera)
       values ($1, $2, 'Flan', 'flan', 'BIEN', 'VENDIBLE', 'UNIDAD', 'CONTEO', 'UNIDAD', '1', '21', false, true, $3, 'Casero')`,
      [producto, empresa, seccion],
    );
    await q(
      "insert into grupo_de_elecciones (id, empresa_id, producto_id, clase, es_tamano, nombre, nombre_clave, es_obligatorio, admite_varias, se_muestra_en_vidriera, orden, activo) values ($1, $2, $3, 'ADICIONAL', false, 'Extras', 'extras', false, false, true, 0, true)",
      [randomUUID(), empresa, producto],
    );
    await q(
      "insert into vidriera_publica (id, empresa_id, sucursal_id, codigo, nombre) values ($1, $2, $3, 'codigo_de_prueba_de_la_vidriera', 'Parador')",
      [randomUUID(), empresa, sucursal],
    );
    await q(
      "insert into identidad_de_vidriera_de_empresa (empresa_id, color_principal, creado_por) values ($1, '#112233', $2)",
      [empresa, persona],
    );
    await q(
      "insert into lugar_en_vidriera_de_producto (empresa_id, producto_id, orden, destacado, actualizado_por, actualizado_en) values ($1, $2, 3, true, $3, now())",
      [empresa, producto, persona],
    );
    await q(
      "insert into conjunto_en_la_vidriera (empresa_id, sucursal_id, producto_id, seccion_de_vidriera_id, sale, actualizado_por, actualizado_en) values ($1, $2, $3, $4, true, $5, now())",
      [empresa, sucursal, combo, seccion, persona],
    );
    await q(
      "insert into componente_de_conjunto (empresa_id, version_id, posicion, tipo, cantidad, candidatos, seccion_de_vidriera_id) values ($1, $2, 1, 'ELECCION_EN_SECCION', 1, 0, $3)",
      [empresa, randomUUID(), seccion],
    );
    await q(
      "insert into familia_de_producto (id, empresa_id, nombre, nombre_clave, agrupar_en_vidriera, forma_en_la_vidriera, creado_por) values ($1, $2, 'Pastas', 'pastas', true, 'TABLA', $3)",
      [randomUUID(), empresa, persona],
    );
    await q(
      "insert into disponibilidad_de_producto (empresa_id, producto_id, oculto, fuera_de_vidriera, actualizado_por, actualizado_en) values ($1, $2, false, true, $3, now())",
      [empresa, producto, persona],
    );
    await q("reset session_replication_role");

    carpetaPrevia = await mkdtemp(join(tmpdir(), "pedernal-mig-0365-"));
    for (const archivo of await readdir(CARPETA_DE_MIGRACIONES))
      if (/^\d{4}_.*\.sql$/.test(archivo) ? archivo < NOMBRE : archivo.endsWith(".json"))
        await copyFile(join(CARPETA_DE_MIGRACIONES, archivo), join(carpetaPrevia, archivo));
    sinMigrar = await baseVacia(base as BaseDePruebas);
    await aplicarMigraciones(sinMigrar.url, carpetaPrevia);
    const cliente = new pg.Client({ connectionString: sinMigrar.url });
    await cliente.connect();
    try {
      esquemaPrevio = await esquemaDe(cliente);
      cuerposPrevios = await cuerposDe(cliente);
    } finally {
      await cliente.end();
    }
  });
  afterAll(async () => {
    await dueno?.end();
    await aparte?.destruir();
    await sinMigrar?.destruir();
    if (carpetaPrevia !== undefined) await rm(carpetaPrevia, { recursive: true, force: true });
    if (carpetaHasta !== undefined) await rm(carpetaHasta, { recursive: true, force: true });
  });

  it("ida y vuelta: ningún valor cambia, la reversión deja el esquema de antes y se puede volver a aplicar", async () => {
    const esquemaNuevo = await esquemaDe(dueno);
    const conNombresNuevos = await datos();

    await revertir();
    expect(await esquemaDe(dueno)).toEqual(esquemaPrevio);
    expect(await datos()).toEqual(conNombresNuevos);
    // Repetir la reversión no hace nada.
    await revertir();
    expect(await esquemaDe(dueno)).toEqual(esquemaPrevio);

    expect((await migrar()).aplicadas).toEqual([NOMBRE]);
    expect(await esquemaDe(dueno)).toEqual(esquemaNuevo);
    expect(await datos()).toEqual(conNombresNuevos);
    // Repetir la migración no hace nada.
    expect((await migrar()).aplicadas).toEqual([]);
  });

  it("cada función conserva su cuerpo, salvo los nombres que se renombran", async () => {
    const ordenar = (filas: typeof cuerposPrevios) =>
      [...filas].sort((a, b) => (a.funcion < b.funcion ? -1 : a.funcion > b.funcion ? 1 : 0));
    const esperados = cuerposPrevios.map((f) => ({
      funcion: conNombresDeVidriera(f.funcion),
      prosrc: conNombresDeVidriera(f.prosrc),
    }));
    expect(ordenar(await cuerposDe(dueno))).toEqual(ordenar(esperados));
  });

  it("la cadena 0364 y 0365 se revierte de la última a la primera y se vuelve a aplicar igual", async () => {
    const esquemaNuevo = await esquemaDe(dueno);
    const antes = await datos();
    await revertir();
    await dueno.query(
      await readFile(
        join(CARPETA_DE_MIGRACIONES, "reversiones/0364_revertir_renombrar_estadia_a_reserva.sql"),
        "utf8",
      ),
    );
    expect((await migrar()).aplicadas).toEqual(["0364_renombrar_estadia_a_reserva.sql", NOMBRE]);
    expect(await esquemaDe(dueno)).toEqual(esquemaNuevo);
    expect(await datos()).toEqual(antes);
  });

  it("cada columna renombrada tenía datos al hacer la ida y vuelta", async () => {
    for (const [tabla, columna] of [
      ["producto", "seccion_de_vidriera_id"],
      ["producto", "descripcion_en_vidriera"],
      ["componente_de_conjunto", "seccion_de_vidriera_id"],
      ["conjunto_en_la_vidriera", "seccion_de_vidriera_id"],
      ["grupo_de_elecciones", "se_muestra_en_vidriera"],
      ["familia_de_producto", "agrupar_en_vidriera"],
      ["familia_de_producto", "forma_en_la_vidriera"],
      ["disponibilidad_de_producto", "fuera_de_vidriera"],
      ["vidriera_publica", "id"],
      ["identidad_de_vidriera_de_empresa", "empresa_id"],
      ["lugar_en_vidriera_de_producto", "producto_id"],
      ["seccion_de_vidriera", "id"],
    ]) {
      const { rows } = await dueno.query<{ n: string }>(
        `select count(${columna}) as n from ${tabla}`,
      );
      expect(Number(rows[0]?.n), `${tabla}.${columna}`).toBeGreaterThan(0);
    }
  });

  it("no queda ninguna función, vista, política, disparador ni restricción con un nombre viejo", async () => {
    const { rows } = await dueno.query<{ que: string }>(
      `select proname as que from pg_proc where pronamespace = 'public'::regnamespace and (proname ~ $1 or prosrc ~ $1)
       union all select policyname from pg_policies where policyname ~ $1 or coalesce(qual, '') ~ $1 or coalesce(with_check, '') ~ $1
       union all select viewname from pg_views where schemaname = 'public' and (viewname ~ $1 or definition ~ $1)
       union all select matviewname from pg_matviews where schemaname = 'public' and (matviewname ~ $1 or definition ~ $1)
       union all select tgname from pg_trigger where not tgisinternal and tgname ~ $1
       union all select conname from pg_constraint where connamespace = 'public'::regnamespace and conname ~ $1`,
      [NOMBRES_VIEJOS],
    );
    expect(rows).toEqual([]);
  });
});
