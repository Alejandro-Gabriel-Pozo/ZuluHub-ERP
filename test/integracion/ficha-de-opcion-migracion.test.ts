import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { nombreUnico } from "./unicos";
import { comoEmpresa, crearBaseAparte, crearEmpresaActiva, crearEntornoDePrueba } from "./entorno";
import { grupoDeBase, opcionDeBase, productoDeBase } from "./catalogo-apoyo";
import type { BaseDePruebas } from "./global";
import { SesionDePrueba } from "./sesiones";
import {
  LARGO_MAXIMO_DE_LA_DESCRIPCION_DE_OPCION,
  descripcionDeOpcionDesdeTexto,
} from "../../src/primitivas/texto/descripcion-de-opcion";
import { revertirElRenombre } from "./renombre-de-vidriera-apoyo";

/**
 * 0126 (ficha de opción por empresa) contra una base real: forma y privilegios, la lectura pública por columna, aislamiento entre empresas, la ficha única por (grupo, nombre),
 * que lo que la identifica no cambie, que una opción solo se vincule a la ficha de SU grupo y SU nombre (y activa), el largo de la descripción igual al de la primitiva, y la reversión.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 120_000 });
const CARPETA = join(import.meta.dirname, "../../migraciones/reversiones");

describe.skipIf(base === null)("migración 0126: ficha de opción", () => {
  // Base PROPIA: la reversión hace DDL con AccessExclusive y en la base compartida se cruzaría con otros archivos que corren a la vez.
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entorno: ReturnType<typeof crearEntornoDePrueba>;
  let dueno: pg.Client;
  let empresa: string;
  let otra: string;

  const comoApp = (e: string) =>
    SesionDePrueba.abrir(propia.base, "pedernal_app", comoEmpresa(e as never));
  const intentar = async (e: string, sql: string, p: unknown[] = []): Promise<string | null> => {
    const s = await comoApp(e);
    try {
      const r = await s.intentar(sql, p);
      if (r.ok) {
        await s.confirmar();
        return null;
      }
      return `${r.codigo}:${r.restriccion ?? ""}`;
    } finally {
      await s.cerrar();
    }
  };
  const ficha = async (
    e: string,
    grupo: string,
    nombre: string,
    descripcion = "Tomate y crema",
    id: string = randomUUID(),
  ): Promise<string> => {
    const falla = await intentar(
      e,
      "insert into ficha_de_opcion (id, empresa_id, grupo_clave, nombre, nombre_clave, descripcion) values ($1, $2, lower($3), $4, lower($4), $5)",
      [id, e, grupo, nombre, descripcion],
    );
    if (falla !== null) throw new Error(`no se pudo crear la ficha ${nombre}: ${falla}`);
    return id;
  };
  /** Un producto con un grupo y una opción, armados con el dueño de la base (solo para montar el escenario). */
  const opcion = async (e: string, grupo: string, nombre: string) => {
    const p = await productoDeBase(dueno, e);
    const g = await grupoDeBase(dueno, e, p, { clase: "INCLUIDA", nombre: grupo });
    const o = await opcionDeBase(dueno, e, p, g, { nombre });
    return { producto: p, grupo: g, opcion: o.opcion };
  };
  const vincular = (e: string, opcionId: string, fichaId: string | null) =>
    intentar(e, "update opcion set ficha_id = $2 where id = $1", [opcionId, fichaId]);

  beforeAll(async () => {
    propia = await crearBaseAparte(base as BaseDePruebas);
    entorno = crearEntornoDePrueba(propia.base, 6);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    empresa = (await crearEmpresaActiva(entorno)).empresa;
    otra = (await crearEmpresaActiva(entorno)).empresa;
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await propia.destruir();
  });

  describe("forma y privilegios", () => {
    it("RLS activa y forzada; nadie recibe DELETE ni TRUNCATE; el rol público no escribe; la app escribe solo por columna", async () => {
      const rls = await dueno.query<{ a: boolean; b: boolean }>(
        "select relrowsecurity as a, relforcerowsecurity as b from pg_class where relname = 'ficha_de_opcion'",
      );
      expect(rls.rows).toEqual([{ a: true, b: true }]);
      const roles = [
        "pedernal_app",
        "pedernal_grupo",
        "pedernal_trabajos",
        "pedernal_plataforma",
        "pedernal_publico",
      ];
      const privilegios = await dueno.query<{ r: string; p: string }>(
        `select r, p from unnest($1::text[]) r, unnest(array['DELETE','TRUNCATE']) p where has_table_privilege(r, 'ficha_de_opcion', p)`,
        [roles],
      );
      expect(privilegios.rows).toEqual([]);
      const escritura = await dueno.query<{ r: string; p: string }>(
        `select r, p from unnest(array['pedernal_grupo','pedernal_trabajos','pedernal_plataforma','pedernal_publico']) r, unnest(array['INSERT','UPDATE']) p
          where has_table_privilege(r, 'ficha_de_opcion', p)`,
      );
      expect(escritura.rows).toEqual([]);
      const columnas = await dueno.query<{ p: string; c: string }>(
        `select privilege_type as p, column_name as c from information_schema.column_privileges
          where grantee = 'pedernal_app' and table_name = 'ficha_de_opcion' and privilege_type in ('INSERT','UPDATE') order by 1, 2`,
      );
      const de = (p: string) => columnas.rows.filter((r) => r.p === p).map((r) => r.c);
      expect(de("UPDATE")).toEqual(["activa", "descripcion"]);
      expect(de("INSERT")).toEqual([
        "activa",
        "creado_por",
        "descripcion",
        "empresa_id",
        "grupo_clave",
        "id",
        "nombre",
        "nombre_clave",
      ]);
    });

    it("el rol público lee por columna solo lo de la carta (ni quién la creó ni cuándo) y de la opción solo el vínculo", async () => {
      const { rows } = await dueno.query<{ t: string; c: string }>(
        `select table_name as t, column_name as c from information_schema.column_privileges
          where grantee = 'pedernal_publico' and privilege_type = 'SELECT' and table_name in ('ficha_de_opcion', 'opcion') order by 1, 2`,
      );
      const porTabla = (t: string) => rows.filter((r) => r.t === t).map((r) => r.c);
      expect(porTabla("ficha_de_opcion")).toEqual([
        "activa",
        "descripcion",
        "empresa_id",
        "id",
        "nombre",
      ]);
      expect(porTabla("opcion")).toEqual([
        "activa",
        "empresa_id",
        "ficha_id",
        "grupo_id",
        "id",
        "orden",
      ]);
    });

    it("sin código de carta el rol público no ve ninguna ficha", async () => {
      await ficha(empresa, nombreUnico("Salsa"), nombreUnico("Publica"));
      const s = await SesionDePrueba.abrir(propia.base, "pedernal_publico", null);
      try {
        const r = await s.intentar("select id from ficha_de_opcion");
        expect(r.ok && r.rows.length).toBe(0);
      } finally {
        await s.cerrar();
      }
    });
  });

  describe("la ficha", () => {
    it("es única por (empresa, grupo, nombre): repetirla se rechaza aunque cambie el texto o las mayúsculas; otra empresa puede tener la suya", async () => {
      const grupo = nombreUnico("Salsa");
      const nombre = nombreUnico("Rosa");
      await ficha(empresa, grupo, nombre);
      const otraConElMismoNombre = (e: string, n: string) =>
        intentar(
          e,
          "insert into ficha_de_opcion (empresa_id, grupo_clave, nombre, nombre_clave, descripcion) values ($1, lower($2), $3, lower($3), 'x')",
          [e, grupo, n],
        );
      expect(await otraConElMismoNombre(empresa, nombre)).toBe("23505:ficha_de_opcion_nombre_uk");
      expect(await otraConElMismoNombre(empresa, nombre.toUpperCase())).toBe(
        "23505:ficha_de_opcion_nombre_uk",
      );
      expect(await otraConElMismoNombre(otra, nombre)).toBeNull();
    });

    it("la descripción va de 1 a 120 caracteres, de una línea y con la lista de permitidos (el mismo largo que la primitiva)", async () => {
      expect(LARGO_MAXIMO_DE_LA_DESCRIPCION_DE_OPCION).toBe(120);
      const grupo = nombreUnico("Salsa");
      const alta = (descripcion: string) =>
        intentar(
          empresa,
          "insert into ficha_de_opcion (empresa_id, grupo_clave, nombre, nombre_clave, descripcion) values ($1, lower($2), $3, lower($3), $4)",
          [empresa, grupo, nombreUnico("Opc"), descripcion],
        );
      expect(await alta("a".repeat(120))).toBeNull();
      expect(await alta("a".repeat(121))).toBe("23514:ficha_de_opcion_descripcion_ck");
      expect(await alta("")).toBe("23514:ficha_de_opcion_descripcion_ck");
      expect(await alta("<b>x</b>")).toBe("23514:ficha_de_opcion_descripcion_ck");
      expect(await alta("dos\nlíneas")).toBe("23514:ficha_de_opcion_descripcion_ck");
      expect(await alta(" con espacio al borde ")).toBe("23514:ficha_de_opcion_descripcion_ck");
    });

    it("espejo carácter por carácter: la base acepta una descripción si y solo si la primitiva la acepta tal cual (todo el plano básico, los signos del catálogo, invisibles y planos altos)", async () => {
      const puntos: number[] = [];
      // U+0000 no cabe en un texto de Postgres: ni llega a la base; la primitiva lo rechaza.
      expect(descripcionDeOpcionDesdeTexto("a\u0000b").ok).toBe(false);
      for (let i = 1; i <= 0x2fff; i += 1) if (i < 0xd800 || i > 0xdfff) puntos.push(i);
      for (let i = 0xfe00; i <= 0xffff; i += 1) puntos.push(i);
      for (const i of [0x10000, 0x1f1e6, 0x1f600, 0x1f9d1, 0xe0001, 0xe0020, 0x10ffff])
        puntos.push(i);
      const textos = puntos.map((i) => `a${String.fromCodePoint(i)}b`);
      const enLaBase = await dueno.query<{ t: string; ok: boolean }>(
        "select t, texto_de_catalogo_valido(t, $2) as ok from unnest($1::text[]) as t",
        [textos, LARGO_MAXIMO_DE_LA_DESCRIPCION_DE_OPCION],
      );
      const distintos = enLaBase.rows
        .filter((f) => {
          const r = descripcionDeOpcionDesdeTexto(f.t);
          return f.ok !== (r.ok && r.valor === f.t);
        })
        .map((f) => `U+${(f.t.codePointAt(1) ?? 0).toString(16).toUpperCase()}`);
      expect(distintos, "caracteres que la base y la primitiva juzgan distinto").toEqual([]);
      // Los seis signos del catálogo valen en las dos.
      for (const signo of ["¿", "¡", "?", "!", "%", "$"]) {
        const t = `Papa ${signo}`;
        expect(descripcionDeOpcionDesdeTexto(t).ok).toBe(true);
        expect(
          (
            await dueno.query<{ ok: boolean }>("select texto_de_catalogo_valido($1, 120) as ok", [
              t,
            ])
          ).rows[0]?.ok,
        ).toBe(true);
      }
    });

    it("nace activa y en la versión 1; reescribir la descripción sube la versión; lo que la identifica no cambia ni por el dueño; no se borra", async () => {
      const id = await ficha(empresa, nombreUnico("Salsa"), nombreUnico("Crema"));
      const antes = await dueno.query("select activa, version from ficha_de_opcion where id = $1", [
        id,
      ]);
      expect(antes.rows[0]).toEqual({ activa: true, version: 1 });
      expect(
        await intentar(
          empresa,
          "update ficha_de_opcion set descripcion = 'Crema y verdeo' where id = $1",
          [id],
        ),
      ).toBeNull();
      const despues = await dueno.query(
        "select descripcion, version from ficha_de_opcion where id = $1",
        [id],
      );
      expect(despues.rows[0]).toEqual({ descripcion: "Crema y verdeo", version: 2 });
      // La app no tiene permiso sobre el nombre; el dueño sí, y es el disparador el que lo frena.
      expect(
        await intentar(empresa, "update ficha_de_opcion set nombre = 'Otra' where id = $1", [id]),
      ).toMatch(/^42501/);
      expect(
        await dueno
          .query(
            "update ficha_de_opcion set nombre = 'Otra', nombre_clave = 'otra' where id = $1",
            [id],
          )
          .then(
            () => null,
            (e: { constraint?: string }) => e.constraint ?? "?",
          ),
      ).toBe("ficha_de_opcion_identidad_inmutable");
      expect(
        await dueno.query("delete from ficha_de_opcion where id = $1", [id]).then(
          () => null,
          () => "frenado",
        ),
      ).toBe("frenado");
    });

    it("aislamiento: otra empresa no ve ni toca la ficha", async () => {
      const id = await ficha(empresa, nombreUnico("Salsa"), nombreUnico("Aislada"));
      const s = await comoApp(otra);
      try {
        const r = await s.intentar("select id from ficha_de_opcion where id = $1", [id]);
        expect(r.ok && r.rows.length).toBe(0);
      } finally {
        await s.cerrar();
      }
      expect(
        await intentar(otra, "update ficha_de_opcion set descripcion = 'pisada' where id = $1", [
          id,
        ]),
      ).toBeNull();
      const { rows } = await dueno.query("select descripcion from ficha_de_opcion where id = $1", [
        id,
      ]);
      expect(rows[0]).toEqual({ descripcion: "Tomate y crema" });
    });

    it("dos altas simultáneas de la misma ficha: gana una sola", async () => {
      const grupo = nombreUnico("Salsa");
      const nombre = nombreUnico("Carrera");
      const alta = () =>
        intentar(
          empresa,
          "insert into ficha_de_opcion (empresa_id, grupo_clave, nombre, nombre_clave, descripcion) values ($1, lower($2), $3, lower($3), 'x')",
          [empresa, grupo, nombre],
        );
      const [a, b] = await Promise.all([alta(), alta()]);
      expect([a, b].filter((x) => x === null)).toHaveLength(1);
      expect([a, b].filter((x) => x === "23505:ficha_de_opcion_nombre_uk")).toHaveLength(1);
    });
  });

  describe("el vínculo con la opción", () => {
    it("una opción se vincula a la ficha de SU grupo y SU nombre; a otra no", async () => {
      const grupo = nombreUnico("Salsa");
      const nombre = nombreUnico("Rosa");
      const o = await opcion(empresa, grupo, nombre);
      const buena = await ficha(empresa, grupo, nombre);
      const otroNombre = await ficha(empresa, grupo, nombreUnico("Crema"));
      const otroGrupo = await ficha(empresa, nombreUnico("Guarnicion"), nombre);
      expect(await vincular(empresa, o.opcion, otroNombre)).toBe("23514:opcion_ficha_no_coincide");
      expect(await vincular(empresa, o.opcion, otroGrupo)).toBe("23514:opcion_ficha_no_coincide");
      expect(await vincular(empresa, o.opcion, buena)).toBeNull();
      // Repetir el mismo vínculo no es un error (no cambia nada) y sacarlo es poner null.
      expect(await vincular(empresa, o.opcion, buena)).toBeNull();
      expect(await vincular(empresa, o.opcion, null)).toBeNull();
      const { rows } = await dueno.query("select ficha_id from opcion where id = $1", [o.opcion]);
      expect(rows[0]).toEqual({ ficha_id: null });
    });

    it("una ficha desactivada no se vincula; las ya vinculadas siguen vinculadas", async () => {
      const grupo = nombreUnico("Salsa");
      const nombre = nombreUnico("Vieja");
      const o1 = await opcion(empresa, grupo, nombre);
      const o2 = await opcion(empresa, grupo, nombre);
      const id = await ficha(empresa, grupo, nombre);
      expect(await vincular(empresa, o1.opcion, id)).toBeNull();
      expect(
        await intentar(empresa, "update ficha_de_opcion set activa = false where id = $1", [id]),
      ).toBeNull();
      expect(await vincular(empresa, o2.opcion, id)).toBe("23514:opcion_ficha_desactivada");
      const { rows } = await dueno.query("select ficha_id from opcion where id = $1", [o1.opcion]);
      expect(rows[0]).toEqual({ ficha_id: id });
    });

    it("la ficha de otra empresa no se vincula (el disparador no la ve y la clave foránea es compuesta); una opción nueva también se valida al nacer", async () => {
      const grupo = nombreUnico("Salsa");
      const nombre = nombreUnico("Ajena");
      const o = await opcion(empresa, grupo, nombre);
      const ajena = await ficha(otra, grupo, nombre);
      expect(await vincular(empresa, o.opcion, ajena)).toBe("23514:opcion_ficha_no_coincide");
      // Con el disparador desactivado (solo el dueño puede), la clave foránea compuesta sigue frenándola.
      await dueno.query("alter table opcion disable trigger opcion_ficha_coincide_cambio");
      try {
        expect(
          await dueno
            .query("update opcion set ficha_id = $2 where id = $1", [o.opcion, ajena])
            .then(
              () => null,
              (e: { constraint?: string }) => e.constraint ?? "?",
            ),
        ).toBe("opcion_ficha_fkey");
      } finally {
        await dueno.query("alter table opcion enable trigger opcion_ficha_coincide_cambio");
      }
      const propiaFicha = await ficha(empresa, grupo, nombre);
      const nueva = randomUUID();
      expect(
        await intentar(
          empresa,
          "insert into opcion (id, empresa_id, producto_id, grupo_id, nombre_clave, orden, ficha_id) values ($1, $2, $3, $4, 'distinta', 0, $5)",
          [nueva, empresa, o.producto, o.grupo, propiaFicha],
        ),
      ).toBe("23514:opcion_ficha_no_coincide");
    });

    it("la lectura pública ve la ficha de la empresa de la carta en línea, y de ninguna otra", async () => {
      const grupo = nombreUnico("Salsa");
      const nombre = nombreUnico("Publica");
      const id = await ficha(empresa, grupo, nombre, "Se lee en la carta");
      const sucursal = (
        await dueno.query<{ id: string }>("select id from sucursal where empresa_id = $1 limit 1", [
          empresa,
        ])
      ).rows[0]?.id;
      expect(sucursal).toBeDefined();
      const codigo = randomUUID().replace(/-/g, "") + "ab";
      await dueno.query(
        "insert into vidriera_publica (id, empresa_id, sucursal_id, codigo, nombre, estado) values ($1, $2, $3, $4, 'Carta', 'EN_LINEA')",
        [randomUUID(), empresa, sucursal, codigo],
      );
      const s = await SesionDePrueba.abrir(propia.base, "pedernal_publico", null);
      try {
        await s.directo("select set_config('app.codigo_de_carta', $1, true)", [codigo]);
        const r = await s.intentar("select descripcion from ficha_de_opcion where id = $1", [id]);
        expect(r.ok && r.rows).toEqual([{ descripcion: "Se lee en la carta" }]);
        const ajena = await ficha(otra, grupo, nombre);
        const r2 = await s.intentar("select id from ficha_de_opcion where id = $1", [ajena]);
        expect(r2.ok && r2.rows.length).toBe(0);
      } finally {
        await s.cerrar();
      }
    });

    it("convive con las otras variables públicas (host, portal y nombre de la dirección: 0078, 0122 y 0123): la ficha sale solo por el código de la carta, sin error de recursión y sin lecturas cruzadas", async () => {
      const grupo = nombreUnico("Salsa");
      const nombre = nombreUnico("Cruce");
      // Una empresa propia: una carta por sucursal, y otras pruebas ya usaron la de `empresa`.
      const propiaA = (await crearEmpresaActiva(entorno)).empresa;
      const deA = await ficha(propiaA, grupo, nombre, "Solo de A");
      const deB = await ficha(otra, grupo, nombre, "Solo de B");
      const sucursal = (
        await dueno.query<{ id: string }>("select id from sucursal where empresa_id = $1 limit 1", [
          propiaA,
        ])
      ).rows[0]?.id;
      const codigo = randomUUID().replace(/-/g, "") + "cd";
      await dueno.query(
        "insert into vidriera_publica (id, empresa_id, sucursal_id, codigo, nombre, estado) values ($1, $2, $3, $4, 'Carta', 'EN_LINEA')",
        [randomUUID(), propiaA, sucursal, codigo],
      );
      const leer = async (ajustes: readonly (readonly [string, string])[]) => {
        const s = await SesionDePrueba.abrir(propia.base, "pedernal_publico", null);
        try {
          for (const [n, v] of ajustes) await s.directo("select set_config($1, $2, true)", [n, v]);
          const r = await s.intentar(
            "select id from ficha_de_opcion where id = any($1) order by descripcion",
            [[deA, deB]],
          );
          if (!r.ok) throw new Error(`la lectura falló: ${r.codigo}`);
          return r.rows.map((f) => (f as { id: string }).id);
        } finally {
          await s.cerrar();
        }
      };
      // Solo el código de A: la ficha de A.
      expect(await leer([["app.codigo_de_carta", codigo]])).toEqual([deA]);
      // El código de A junto con el host y el portal de B: sigue siendo solo la de A (las otras variables no abren fichas).
      expect(
        await leer([
          ["app.codigo_de_carta", codigo],
          ["app.empresa_del_host", otra],
          ["app.empresa_del_portal", otra],
        ]),
      ).toEqual([deA]);
      // Con las variables de la dirección por nombre (0123) junto al código de A: sigue siendo solo la de A; sin código, ninguna.
      const porNombre = [
        ["app.nombre_de_carta", "la-carta"],
        ["app.marca_del_host", randomUUID()],
        ["app.empresa_del_nombre", otra],
      ] as const;
      expect(await leer([["app.codigo_de_carta", codigo], ...porNombre])).toEqual([deA]);
      expect(await leer([...porNombre])).toEqual([]);
      // El host y el portal de B sin código: ninguna ficha.
      expect(
        await leer([
          ["app.empresa_del_host", otra],
          ["app.empresa_del_portal", otra],
        ]),
      ).toEqual([]);
    });
  });

  describe("reversión", () => {
    it("el script existe, pide confirmación con datos y no usa CASCADE", async () => {
      const texto = await readFile(join(CARPETA, "0126_revertir_ficha_de_opcion.sql"), "utf8");
      expect(texto).toContain("pedernal.confirmar_reversion");
      expect(texto).toContain("DESTRUCTIVA");
      expect(texto).not.toMatch(/DROP[^;]*CASCADE/i);
    });

    it("sin confirmación frena si hay fichas o vínculos; con ella revierte, se puede repetir y volver a aplicar (todo dentro de una transacción que se deshace)", async () => {
      const migraciones = join(import.meta.dirname, "../../migraciones");
      const reversion = await readFile(join(CARPETA, "0126_revertir_ficha_de_opcion.sql"), "utf8");
      const migracion = await readFile(join(migraciones, "0126_ficha_de_opcion.sql"), "utf8");
      const c = new pg.Client({ connectionString: propia.base.dueno });
      await c.connect();
      await revertirElRenombre(c);
      try {
        const registro = () =>
          c
            .query<{ n: number }>(
              "select count(*)::int as n from migracion where nombre like '0126_%'",
            )
            .then((r) => r.rows[0]?.n);
        expect(await registro()).toBe(1);
        // Sin confirmar, con datos: frena y no cambia nada.
        await c.query("begin");
        await expect(c.query(reversion)).rejects.toMatchObject({ code: "55000" });
        await c.query("rollback");
        await c.query("begin");
        await c.query("set local lock_timeout = '60s'");
        await c.query("set local pedernal.confirmar_reversion = 'SI'");
        await c.query(reversion);
        await c.query(reversion);
        const fuera = await c.query(
          `select to_regclass('public.ficha_de_opcion') as f,
                  (select count(*) from information_schema.columns where table_name = 'opcion' and column_name = 'ficha_id')::int as c`,
        );
        expect(fuera.rows[0]).toEqual({ f: null, c: 0 });
        expect(await registro()).toBe(0);
        await c.query(migracion);
        const dentro = await c.query<{ f: string }>(
          "select to_regclass('public.ficha_de_opcion') as f",
        );
        expect(dentro.rows[0]?.f).toBe("ficha_de_opcion");
      } finally {
        await c.query("rollback").catch(() => undefined);
        await c.end();
      }
    });
  });
});
