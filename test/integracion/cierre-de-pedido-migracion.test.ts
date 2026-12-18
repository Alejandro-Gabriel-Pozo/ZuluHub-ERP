import { createHash, randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { comprobanteDeBase, proveedorDeBase } from "./compras-apoyo";
import { crearBaseAparte } from "./entorno";
import {
  acepta,
  check,
  clave,
  conAppDe,
  crearMundo,
  denegado,
  filas,
  type Mundo,
} from "./fiscal-apoyo";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";
import { SesionDePrueba } from "./sesiones";

/**
 * Migración 0210 (cierre de un pedido de pago). SQL directo con los roles reales sobre una base propia. Previene: cerrar dos veces el mismo pedido (única, también a la vez con ON CONFLICT), cerrar un espejo de anulación o un pedido de otra empresa, cerrar a nombre de otra persona,
 * editar, borrar o vaciar un cierre, ver o cerrar lo de otra empresa, que el rol público o la aplicación tengan más privilegios que los previstos y una reversión que descarta cierres.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const sha = (t: string): string => createHash("sha256").update(t).digest("hex");
const DESTINATARIO = "administracion@hotel.test";

describe.skipIf(base === null)("migración 0210: cierre de un pedido de pago (SQL directo)", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let dueno: pg.Client;
  let m: Mundo;
  let otra: Mundo;
  let proveedor: string;
  let proveedorDeOtra: string;
  const b = () => propia.base;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    m = await crearMundo(dueno);
    otra = await crearMundo(dueno);
    proveedor = await proveedorDeBase(dueno, m);
    proveedorDeOtra = await proveedorDeBase(dueno, otra);
  });
  afterAll(async () => {
    await dueno.end();
    await propia.destruir();
  });

  /** Un pedido original completo (con su línea, ya confirmado) de una empresa. */
  const pedido = async (mundo: Mundo = m): Promise<string> => {
    const prov = mundo === m ? proveedor : proveedorDeOtra;
    const comprobante = await comprobanteDeBase(dueno, mundo, prov);
    const id = randomUUID();
    await conAppDe(b(), mundo, async (s) => {
      acepta(
        await s.intentar(
          `insert into pedido_de_pago (id, empresa_id, proveedor_id, destinatario, token_de_respuesta, total, clave_idempotencia, huella, registrado_por)
           values ($1, $2, $3, $4, $5, '1000.00', $6, $7, $8)`,
          [
            id,
            mundo.empresa,
            prov,
            DESTINATARIO,
            randomBytes(16).toString("hex"),
            `pedido-${randomUUID()}`,
            sha(id),
            mundo.persona,
          ],
        ),
      );
      acepta(
        await s.intentar(
          "insert into pedido_de_pago_factura (empresa_id, pedido_id, numero, comprobante_id, importe_pedido) values ($1, $2, 1, $3, '1000.00')",
          [mundo.empresa, id, comprobante],
        ),
      );
      acepta(await s.confirmar());
    });
    return id;
  };
  const SQL_CIERRE =
    "insert into cierre_de_pedido (empresa_id, pedido_id, cerrado_por) values ($1, $2, $3)";

  it("se cierra un pedido original; cerrarlo otra vez es la misma fila (única y ON CONFLICT DO NOTHING), también a la vez", async () => {
    const id = await pedido();
    await conAppDe(b(), m, async (s) => {
      filas(await s.intentar(SQL_CIERRE, [m.empresa, id, m.persona]), 1);
      clave(await s.intentar(SQL_CIERRE, [m.empresa, id, m.persona]), "cierre_pedido_uk");
      filas(
        await s.intentar(`${SQL_CIERRE} on conflict (empresa_id, pedido_id) do nothing`, [
          m.empresa,
          id,
          m.persona,
        ]),
        0,
      );
      await s.confirmar();
    });
    const otro = await pedido();
    const entrega = () =>
      conAppDe(b(), m, async (s) => {
        const r = await s.intentar(`${SQL_CIERRE} on conflict (empresa_id, pedido_id) do nothing`, [
          m.empresa,
          otro,
          m.persona,
        ]);
        expect(r.ok).toBe(true);
        await s.confirmar();
      });
    await Promise.all([entrega(), entrega(), entrega()]);
    const { rows } = await dueno.query<{ n: number }>(
      "select count(*)::int as n from cierre_de_pedido where empresa_id = $1 and pedido_id = any($2)",
      [m.empresa, [id, otro]],
    );
    expect(rows[0]?.n).toBe(2);
  });

  it("solo un pedido ORIGINAL de la misma empresa se cierra: el espejo de una anulación, uno ajeno o uno inexistente se rechazan", async () => {
    const id = await pedido();
    const espejo = randomUUID();
    await conAppDe(b(), m, async (s) => {
      acepta(
        await s.intentar(
          `insert into pedido_de_pago (id, empresa_id, proveedor_id, destinatario, total, clave_idempotencia, huella, anula_a, motivo_de_anulacion, registrado_por)
           values ($1, $2, $3, $4, '1000.00', $5, $6, $7, 'Se pidió por error', $8)`,
          [
            espejo,
            m.empresa,
            proveedor,
            DESTINATARIO,
            `espejo-${randomUUID()}`,
            sha(id),
            id,
            m.persona,
          ],
        ),
      );
      check(await s.intentar(SQL_CIERRE, [m.empresa, espejo, m.persona]), "cierre_pedido_original");
      expect((await s.intentar(SQL_CIERRE, [m.empresa, randomUUID(), m.persona])).ok).toBe(false);
      await s.confirmar();
    });
    const ajeno = await pedido(otra);
    await conAppDe(b(), m, async (s) => {
      expect((await s.intentar(SQL_CIERRE, [m.empresa, ajeno, m.persona])).ok).toBe(false);
      expect((await s.intentar(SQL_CIERRE, [otra.empresa, ajeno, m.persona])).ok).toBe(false);
    });
  });

  it("nadie cierra a nombre de otra persona ni sin persona", async () => {
    const id = await pedido();
    await conAppDe(b(), m, async (s) => {
      denegado(await s.intentar(SQL_CIERRE, [m.empresa, id, otra.persona]));
    });
    await conAppDe(
      b(),
      m,
      async (s) => {
        denegado(await s.intentar(SQL_CIERRE, [m.empresa, id, m.persona]));
      },
      null,
    );
  });

  it("es de solo inserción: la aplicación no recibe UPDATE ni DELETE y ni el dueño edita, borra ni vacía", async () => {
    const id = await pedido();
    await conAppDe(b(), m, async (s) => {
      filas(await s.intentar(SQL_CIERRE, [m.empresa, id, m.persona]), 1);
      denegado(
        await s.intentar("update cierre_de_pedido set cerrado_por = $1 where empresa_id = $2", [
          otra.persona,
          m.empresa,
        ]),
      );
      denegado(await s.intentar("delete from cierre_de_pedido where empresa_id = $1", [m.empresa]));
      await s.confirmar();
    });
    for (const sentencia of [
      ["update cierre_de_pedido set cerrado_en = now() where pedido_id = $1", [id]],
      ["delete from cierre_de_pedido where pedido_id = $1", [id]],
      ["truncate cierre_de_pedido", []],
    ] as const) {
      await dueno.query("begin");
      await expect(dueno.query(sentencia[0], [...sentencia[1]])).rejects.toThrow();
      await dueno.query("rollback");
    }
  });

  it("cada empresa ve solo sus cierres, y los privilegios son los previstos (la aplicación: leer e insertar por columna; el rol público y PUBLIC: nada)", async () => {
    const id = await pedido();
    const ajeno = await pedido(otra);
    await conAppDe(b(), m, async (s) => {
      filas(await s.intentar(SQL_CIERRE, [m.empresa, id, m.persona]), 1);
      await s.confirmar();
    });
    await conAppDe(b(), otra, async (s) => {
      filas(await s.intentar(SQL_CIERRE, [otra.empresa, ajeno, otra.persona]), 1);
      const visto = await s.intentar("select empresa_id from cierre_de_pedido");
      expect(visto.ok).toBe(true);
      if (visto.ok)
        expect(new Set(visto.rows.map((r) => r["empresa_id"]))).toEqual(new Set([otra.empresa]));
      await s.confirmar();
    });
    const columnas = await dueno.query<{ column_name: string }>(
      "select privilege_type, column_name from information_schema.column_privileges where grantee = 'pedernal_app' and table_name = 'cierre_de_pedido' and privilege_type = 'INSERT' order by 2",
    );
    expect(columnas.rows.map((r) => r.column_name)).toEqual([
      "cerrado_por",
      "empresa_id",
      "id",
      "pedido_id",
    ]);
    const tabla = await dueno.query(
      "select grantee, privilege_type from information_schema.table_privileges where table_name = 'cierre_de_pedido' and grantee in ('pedernal_app', 'pedernal_publico', 'PUBLIC') order by 1, 2",
    );
    expect(tabla.rows).toEqual([{ grantee: "pedernal_app", privilege_type: "SELECT" }]);
    const publica = await SesionDePrueba.abrir(b(), "pedernal_publico", null);
    try {
      denegado(await publica.intentar("select * from cierre_de_pedido"));
    } finally {
      await publica.cerrar();
    }
  });

  describe("reversión", () => {
    const REVERSION = "reversiones/0210_revertir_cierre_de_pedido.sql";
    const MIGRACION = "0210_cierre_de_pedido.sql";
    const foto = async (c: pg.Client): Promise<string> => {
      const tablas = await c.query(
        "select table_name from information_schema.tables where table_schema = 'public' and table_name = 'cierre_de_pedido'",
      );
      const funciones = await c.query(
        "select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'cierre_de_pedido_validar_alta'",
      );
      return JSON.stringify([tablas.rows, funciones.rows]);
    };

    it("sin datos revierte, la migración se puede volver a aplicar con el mismo resultado y repetir la reversión avisa", async () => {
      const aparte = await crearBaseAparte(base as NonNullable<typeof base>);
      const c = new pg.Client({ connectionString: aparte.base.dueno });
      await c.connect();
      try {
        const con = await foto(c);
        const reversion = await readFile(join(CARPETA_DE_MIGRACIONES, REVERSION), "utf8");
        const migracion = await readFile(join(CARPETA_DE_MIGRACIONES, MIGRACION), "utf8");
        await c.query(reversion);
        expect(await foto(c)).toBe("[[],[]]");
        expect(
          (await c.query("select 1 from public.migracion where nombre = $1", [MIGRACION])).rowCount,
        ).toBe(0);
        await c.query(reversion).then(
          () => expect.unreachable("revertir sin la tabla tiene que avisar"),
          (error: unknown) => expect((error as { code?: string }).code).toBe("55000"),
        );
        await c.query(migracion);
        expect(await foto(c)).toBe(con);
      } finally {
        await c.end();
        await aparte.destruir();
      }
    });

    it("con un cierre FRENA (55000) y no cambia nada", async () => {
      const aparte = await crearBaseAparte(base as NonNullable<typeof base>);
      const c = new pg.Client({ connectionString: aparte.base.dueno });
      await c.connect();
      try {
        const mundo = await crearMundo(c);
        const prov = await proveedorDeBase(c, mundo);
        const comprobante = await comprobanteDeBase(c, mundo, prov);
        const id = randomUUID();
        await conAppDe(aparte.base, mundo, async (s) => {
          acepta(
            await s.intentar(
              `insert into pedido_de_pago (id, empresa_id, proveedor_id, destinatario, token_de_respuesta, total, clave_idempotencia, huella, registrado_por)
               values ($1, $2, $3, $4, $5, '1000.00', $6, $7, $8)`,
              [
                id,
                mundo.empresa,
                prov,
                DESTINATARIO,
                randomBytes(16).toString("hex"),
                `pedido-${randomUUID()}`,
                sha(id),
                mundo.persona,
              ],
            ),
          );
          acepta(
            await s.intentar(
              "insert into pedido_de_pago_factura (empresa_id, pedido_id, numero, comprobante_id, importe_pedido) values ($1, $2, 1, $3, '1000.00')",
              [mundo.empresa, id, comprobante],
            ),
          );
          acepta(await s.intentar(SQL_CIERRE, [mundo.empresa, id, mundo.persona]));
          acepta(await s.confirmar());
        });
        const antes = await foto(c);
        const reversion = await readFile(join(CARPETA_DE_MIGRACIONES, REVERSION), "utf8");
        const fallo = await c.query(reversion).then(
          () => null,
          (error: unknown) => error as { code?: string; message?: string },
        );
        expect(fallo?.code).toBe("55000");
        expect(fallo?.message).toContain("no se revierte sin decisión del dueño");
        expect(await foto(c)).toBe(antes);
      } finally {
        await c.end();
        await aparte.destruir();
      }
    });
  });
});
