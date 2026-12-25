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
import { SesionDePrueba, type Intento } from "./sesiones";

/**
 * Migración 0206 (respuestas por correo a un pedido de pago, tramo 4 C2). SQL directo con los roles reales sobre una base propia. Previene: que el ESTADO dependa del caso de uso (lo decide la base: ASIGNADA solo si el remitente es el destinatario del pedido),
 * responder a un pedido que no es original o es de otra empresa, un dato externo fuera de lo permitido (remitente en mayúsculas o con nombre, asunto de varias líneas, cuerpo con controles o enorme), el mismo correo repetido (idempotencia, también dos a la vez), editar o borrar,
 * ver lo de otra empresa, y que la PUERTA PÚBLICA (buscar el pedido por token sin contexto) devuelva algo más que la empresa y el pedido de UN token exacto: sin valor o con otro valor no hay filas, las demás columnas dan error de privilegio y el espejo no se ve.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const sha = (t: string): string => createHash("sha256").update(t).digest("hex");
const token = (): string => randomBytes(16).toString("hex");
const DESTINATARIO = "administracion@hotel.test";

describe.skipIf(base === null)("migración 0206: respuestas a pedidos de pago (SQL directo)", () => {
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

  /** Un pedido original completo (con su línea, ya confirmado) de una empresa; devuelve su id y su token. */
  const pedido = async (
    mundo: Mundo = m,
    destinatario = DESTINATARIO,
  ): Promise<{ id: string; token: string }> => {
    const prov = mundo === m ? proveedor : proveedorDeOtra;
    const comprobante = await comprobanteDeBase(dueno, mundo, prov);
    const id = randomUUID();
    const tk = token();
    await conAppDe(b(), mundo, async (s) => {
      acepta(
        await s.intentar(
          `insert into pedido_de_pago (id, empresa_id, proveedor_id, destinatario, token_de_respuesta, total, clave_idempotencia, huella, registrado_por)
           values ($1, $2, $3, $4, $5, '1000.00', $6, $7, $8)`,
          [
            id,
            mundo.empresa,
            prov,
            destinatario,
            tk,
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
    return { id, token: tk };
  };
  type Datos = Partial<{
    mundo: Mundo;
    mensaje: string;
    remitente: string;
    asunto: string | null;
    cuerpo: string | null;
    estado: string;
    persona: string | null;
  }>;
  const SQL_ALTA = `insert into respuesta_de_pedido (empresa_id, pedido_id, mensaje_externo, remitente, asunto, cuerpo, estado, recibida_en)
                    values ($1, $2, $3, $4, $5, $6, $7, now())`;
  const responder = (s: SesionDePrueba, pedidoId: string, d: Datos = {}): Promise<Intento> =>
    s.intentar(SQL_ALTA, [
      (d.mundo ?? m).empresa,
      pedidoId,
      d.mensaje ?? `msg_${randomUUID()}`,
      d.remitente ?? DESTINATARIO,
      d.asunto === undefined ? "Re: pedido" : d.asunto,
      d.cuerpo === undefined ? "Listo, se paga hoy." : d.cuerpo,
      d.estado ?? "ASIGNADA",
    ]);
  it("el estado lo decide la base: ASIGNADA solo si el remitente es el destinatario del pedido; cualquier otra combinación se rechaza", async () => {
    const p = await pedido();
    await conAppDe(
      b(),
      m,
      async (s) => {
        filas(await responder(s, p.id, { remitente: DESTINATARIO, estado: "ASIGNADA" }), 1);
        filas(await responder(s, p.id, { remitente: "otra@hotel.test", estado: "SIN_ASIGNAR" }), 1);
        check(
          await responder(s, p.id, { remitente: "otra@hotel.test", estado: "ASIGNADA" }),
          "respuesta_estado_regla",
        );
        check(
          await responder(s, p.id, { remitente: DESTINATARIO, estado: "SIN_ASIGNAR" }),
          "respuesta_estado_regla",
        );
        await s.confirmar();
      },
      null,
    );
    const { rows } = await dueno.query(
      "select estado, count(*)::int as n from respuesta_de_pedido where pedido_id = $1 group by estado order by estado",
      [p.id],
    );
    expect(rows).toEqual([
      { estado: "ASIGNADA", n: 1 },
      { estado: "SIN_ASIGNAR", n: 1 },
    ]);
  });

  it("solo se responde a un pedido ORIGINAL de la misma empresa (no al espejo de una anulación, ni a uno de otra empresa, ni a uno que no existe)", async () => {
    const p = await pedido();
    const ajeno = await pedido(otra);
    const espejoId = randomUUID();
    await conAppDe(b(), m, async (s) => {
      acepta(
        await s.intentar(
          `insert into pedido_de_pago (id, empresa_id, proveedor_id, destinatario, total, clave_idempotencia, huella, anula_a, motivo_de_anulacion, registrado_por)
           values ($1, $2, $3, $4, '1000.00', $5, $6, $7, 'Se pidió por error', $8)`,
          [
            espejoId,
            m.empresa,
            proveedor,
            DESTINATARIO,
            `espejo-${randomUUID()}`,
            sha(p.id),
            p.id,
            m.persona,
          ],
        ),
      );
      const r = await responder(s, espejoId);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.codigo).toBe("23514");
      acepta(await s.confirmar());
    });
    for (const pedidoId of [ajeno.id, randomUUID()]) {
      await conAppDe(
        b(),
        m,
        async (s) => {
          const r = await responder(s, pedidoId);
          expect(r.ok).toBe(false);
        },
        null,
      );
    }
  });

  it("los datos externos declaran lo PERMITIDO: remitente en minúsculas y solo la dirección, asunto de una línea, cuerpo sin controles (salvo salto y tabulación) y acotado, mensaje con forma fija", async () => {
    const p = await pedido();
    await conAppDe(
      b(),
      m,
      async (s) => {
        const alta = (d: Datos) =>
          responder(s, p.id, { estado: "SIN_ASIGNAR", remitente: "x@hotel.test", ...d });
        for (const remitente of [
          "Admin@Hotel.test",
          "Admin <admin@hotel.test>",
          " a@b.c",
          "sin-arroba",
          `${"a".repeat(251)}@h.c`,
        ]) {
          check(await alta({ remitente }), "respuesta_remitente_ck");
        }
        check(await alta({ asunto: "dos\nlíneas" }), "respuesta_asunto_ck");
        check(await alta({ asunto: "x".repeat(301) }), "respuesta_asunto_ck");
        for (const cuerpo of [
          "campana\u0007",
          "nulo\u0001",
          "esc\u001b[0m",
          "c1\u0085",
          "x".repeat(20001),
        ]) {
          check(await alta({ cuerpo }), "respuesta_cuerpo_ck");
        }
        for (const mensaje of ["", "con espacio", "con/barra", "x".repeat(201)]) {
          check(await alta({ mensaje }), "respuesta_mensaje_ck");
        }
        filas(await alta({ asunto: null, cuerpo: null }), 1);
        filas(await alta({ cuerpo: "línea 1\n\tlínea 2 con ñ y 日本語 y emoji 🙂" }), 1);
        filas(await alta({ cuerpo: "x".repeat(20000) }), 1);
        await s.confirmar();
      },
      null,
    );
  });

  it("el mismo correo repetido es la misma fila: único (empresa, mensaje) y ON CONFLICT DO NOTHING; dos entregas a la vez dejan UNA", async () => {
    const p = await pedido();
    const mensaje = `msg_${randomUUID()}`;
    await conAppDe(
      b(),
      m,
      async (s) => {
        filas(await responder(s, p.id, { mensaje }), 1);
        clave(await responder(s, p.id, { mensaje }), "respuesta_mensaje_uk");
        await s.confirmar();
      },
      null,
    );
    const repetido = `${SQL_ALTA} on conflict (empresa_id, mensaje_externo) do nothing`;
    const otroMensaje = `msg_${randomUUID()}`;
    const entrega = () =>
      conAppDe(
        b(),
        m,
        async (s) => {
          const r = await s.intentar(repetido, [
            m.empresa,
            p.id,
            otroMensaje,
            DESTINATARIO,
            "Re",
            "ok",
            "ASIGNADA",
          ]);
          expect(r.ok).toBe(true);
          await s.confirmar();
        },
        null,
      );
    await Promise.all([entrega(), entrega(), entrega()]);
    const { rows } = await dueno.query<{ n: number }>(
      "select count(*)::int as n from respuesta_de_pedido where empresa_id = $1 and mensaje_externo = any($2)",
      [m.empresa, [mensaje, otroMensaje]],
    );
    expect(rows[0]?.n).toBe(2);
  });

  it("es de solo inserción: la aplicación no recibe UPDATE ni DELETE, y ni el dueño edita, borra ni vacía", async () => {
    const p = await pedido();
    await conAppDe(
      b(),
      m,
      async (s) => {
        filas(await responder(s, p.id), 1);
        denegado(
          await s.intentar("update respuesta_de_pedido set cuerpo = 'otro' where empresa_id = $1", [
            m.empresa,
          ]),
        );
        denegado(
          await s.intentar("delete from respuesta_de_pedido where empresa_id = $1", [m.empresa]),
        );
        await s.confirmar();
      },
      null,
    );
    await dueno.query("begin");
    await expect(
      dueno.query("update respuesta_de_pedido set cuerpo = 'otro' where pedido_id = $1", [p.id]),
    ).rejects.toThrow();
    await dueno.query("rollback");
    await dueno.query("begin");
    await expect(
      dueno.query("delete from respuesta_de_pedido where pedido_id = $1", [p.id]),
    ).rejects.toThrow();
    await dueno.query("rollback");
    await dueno.query("begin");
    await expect(dueno.query("truncate respuesta_de_pedido")).rejects.toThrow();
    await dueno.query("rollback");
  });

  it("cada empresa ve solo lo suyo y no puede escribir en nombre de otra", async () => {
    const p = await pedido();
    const ajeno = await pedido(otra);
    await conAppDe(
      b(),
      m,
      async (s) => {
        filas(await responder(s, p.id), 1);
        expect((await responder(s, p.id, { mundo: otra })).ok).toBe(false);
        await s.confirmar();
      },
      null,
    );
    await conAppDe(
      b(),
      otra,
      async (s) => {
        filas(await responder(s, ajeno.id, { mundo: otra }), 1);
        const visto = await s.intentar("select empresa_id from respuesta_de_pedido");
        expect(visto.ok).toBe(true);
        if (visto.ok)
          expect(new Set(visto.rows.map((r) => r["empresa_id"]))).toEqual(new Set([otra.empresa]));
        await s.confirmar();
      },
      null,
    );
  });

  describe("la puerta pública (buscar el pedido por el token, sin contexto de empresa)", () => {
    const publica = () => SesionDePrueba.abrir(b(), "pedernal_publico", null);
    const buscar = (s: SesionDePrueba) =>
      s.intentar("select id, empresa_id, token_de_respuesta, anula_a from pedido_de_pago");

    it("con el token exacto ve UNA fila (su empresa y su pedido); sin valor, con otro valor o con parte del token, ninguna", async () => {
      const p = await pedido();
      await pedido(otra);
      const s = await publica();
      try {
        expect(await buscar(s)).toMatchObject({ ok: true, filas: 0 });
        await s.intentar("select set_config('app.token_de_pedido', $1, true)", [token()]);
        expect(await buscar(s)).toMatchObject({ ok: true, filas: 0 });
        await s.intentar("select set_config('app.token_de_pedido', $1, true)", [
          p.token.slice(0, 31),
        ]);
        expect(await buscar(s)).toMatchObject({ ok: true, filas: 0 });
        await s.intentar("select set_config('app.token_de_pedido', $1, true)", [""]);
        expect(await buscar(s)).toMatchObject({ ok: true, filas: 0 });
        await s.intentar("select set_config('app.token_de_pedido', $1, true)", [p.token]);
        const r = await buscar(s);
        expect(r.ok).toBe(true);
        if (r.ok) {
          expect(r.rows).toEqual([
            { id: p.id, empresa_id: m.empresa, token_de_respuesta: p.token, anula_a: null },
          ]);
        }
      } finally {
        await s.cerrar();
      }
    });

    it("las demás columnas de pedido_de_pago y las respuestas dan error de privilegio; el rol público no escribe nada", async () => {
      const p = await pedido();
      const s = await publica();
      try {
        await s.intentar("select set_config('app.token_de_pedido', $1, true)", [p.token]);
        for (const columna of [
          "nota",
          "destinatario",
          "total",
          "proveedor_id",
          "registrado_por",
          "clave_idempotencia",
          "numero",
        ]) {
          denegado(await s.intentar(`select ${columna} from pedido_de_pago`));
        }
        denegado(await s.intentar("select * from pedido_de_pago"));
        denegado(await s.intentar("select * from respuesta_de_pedido"));
        denegado(
          await s.intentar(SQL_ALTA, [
            m.empresa,
            p.id,
            "msg_x",
            DESTINATARIO,
            "a",
            "b",
            "ASIGNADA",
          ]),
        );
        denegado(await s.intentar("update pedido_de_pago set nota = 'x'"));
        denegado(await s.intentar("delete from pedido_de_pago"));
      } finally {
        await s.cerrar();
      }
    });

    it("el pedido espejo (anula_a no nulo) no se ve aunque el valor coincida, y los privilegios del rol público son exactamente cuatro columnas de lectura", async () => {
      const p = await pedido();
      const s = await publica();
      try {
        await s.intentar("select set_config('app.token_de_pedido', $1, true)", [p.token]);
        const r = await s.intentar("select id from pedido_de_pago where anula_a is not null");
        expect(r).toMatchObject({ ok: true, filas: 0 });
      } finally {
        await s.cerrar();
      }
      const columnas = await dueno.query(
        "select column_name, privilege_type from information_schema.column_privileges where grantee = 'pedernal_publico' and table_name = 'pedido_de_pago' order by 1, 2",
      );
      expect(columnas.rows).toEqual([
        { column_name: "anula_a", privilege_type: "SELECT" },
        { column_name: "empresa_id", privilege_type: "SELECT" },
        { column_name: "id", privilege_type: "SELECT" },
        { column_name: "token_de_respuesta", privilege_type: "SELECT" },
      ]);
      const tabla = await dueno.query(
        "select 1 from information_schema.table_privileges where grantee in ('pedernal_publico', 'PUBLIC') and table_name = 'respuesta_de_pedido'",
      );
      expect(tabla.rowCount).toBe(0);
      const app = await dueno.query(
        "select privilege_type from information_schema.table_privileges where grantee = 'pedernal_app' and table_name = 'respuesta_de_pedido' order by 1",
      );
      expect(app.rows).toEqual([{ privilege_type: "SELECT" }]);
    });
  });

  describe("reversión", () => {
    const REVERSION = "reversiones/0206_revertir_respuestas_de_pedidos.sql";
    const MIGRACION = "0206_respuestas_de_pedidos.sql";
    const foto = async (c: pg.Client): Promise<string> => {
      const tablas = await c.query(
        "select table_name from information_schema.tables where table_schema = 'public' and table_name = 'respuesta_de_pedido'",
      );
      const funciones = await c.query(
        "select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'respuesta_validar_alta'",
      );
      const politicas = await c.query(
        "select policyname from pg_policies where tablename = 'pedido_de_pago' and policyname = 'pedido_publico_por_token'",
      );
      const grants = await c.query(
        "select column_name from information_schema.column_privileges where grantee = 'pedernal_publico' and table_name = 'pedido_de_pago' order by 1",
      );
      return JSON.stringify([tablas.rows, funciones.rows, politicas.rows, grants.rows]);
    };

    it("sin datos revierte, la migración se puede volver a aplicar con el mismo resultado y repetir la reversión avisa", async () => {
      const aparte = await crearBaseAparte(base as NonNullable<typeof base>);
      const c = new pg.Client({ connectionString: aparte.base.dueno });
      await c.connect();
      try {
        const con = await foto(c);
        const reversion = await readFile(join(CARPETA_DE_MIGRACIONES, REVERSION), "utf8");
        const migracion = await readFile(join(CARPETA_DE_MIGRACIONES, MIGRACION), "utf8");
        // La cuenta bancaria y los rebotes (0281) miran las respuestas: se bajan primero.
        await c.query(
          await readFile(
            join(CARPETA_DE_MIGRACIONES, "reversiones/0281_revertir_cuenta_bancaria_y_rebotes.sql"),
            "utf8",
          ),
        );
        // Los adjuntos de las respuestas (0280) cuelgan de ellas: se bajan antes.
        await c.query(
          await readFile(
            join(CARPETA_DE_MIGRACIONES, "reversiones/0280_revertir_adjuntos_de_respuestas.sql"),
            "utf8",
          ),
        );
        await c.query(reversion);
        expect(await foto(c)).toBe("[[],[],[],[]]");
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

    it("con una respuesta FRENA (55000) y no cambia nada", async () => {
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
                token(),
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
          acepta(await responder(s, id, { mundo }));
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
