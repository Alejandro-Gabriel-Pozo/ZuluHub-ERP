import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { comprobanteDeBase, proveedorDeBase } from "./compras-apoyo";
import { crearBaseAparte } from "./entorno";
import { acepta, conAppDe, crearMundo, denegado, type Mundo } from "./fiscal-apoyo";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";
import { esperarBloqueo, type Intento, type SesionDePrueba } from "./sesiones";

/**
 * Migración 0195 (adjuntos de Compras): subida_de_archivo y archivo_adjunto. SQL directo con el rol de la aplicación sobre una base propia; cada caso corre en una transacción que se deshace.
 * Previene: la clave de un objeto de OTRA empresa (aislamiento por la base), pasar el tope de 10 adjuntos vigentes (también dos confirmaciones a la vez), confirmar dos veces la misma subida
 * (idempotencia), un adjunto distinto de lo que se pidió subir (tamaño, huella, nombre, tipo, objetivo), editar o borrar un adjunto, anular dos veces o anular algo de otro objetivo, firmar como otra
 * persona y una reversión que descarta datos.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const huella = (t: string): string => createHash("sha256").update(t).digest("hex");

describe.skipIf(base === null)("migración 0195: adjuntos de Compras (SQL directo)", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let dueno: pg.Client;
  let m: Mundo;
  let otra: Mundo;
  let proveedor: string;
  let proveedorDeOtra: string;
  let pagoId: string;

  const b = () => propia.base;
  const idDe = (r: Intento): string => {
    acepta(r);
    return r.ok ? String(r.rows[0]?.["id"]) : "";
  };
  const restriccion = (r: Intento) => (r.ok ? "aceptado" : r.restriccion);

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    m = await crearMundo(dueno);
    otra = await crearMundo(dueno);
    proveedor = await proveedorDeBase(dueno, m);
    proveedorDeOtra = await proveedorDeBase(dueno, otra);
    pagoId = randomUUID();
    await dueno.query("begin");
    await dueno.query(
      `insert into pago_a_proveedor (id, empresa_id, proveedor_id, tipo, fecha_de_pago, importe, clave_idempotencia, huella, registrado_por)
       values ($1, $2, $3, 'PAGO', '2026-10-10', '100.00', $4, $5, $6)`,
      [pagoId, m.empresa, proveedor, `clave-${randomUUID()}`, huella(pagoId), m.persona],
    );
    await dueno.query(
      "insert into medio_de_pago_a_proveedor (empresa_id, pago_id, numero, medio, importe) values ($1, $2, 1, 'TRANSFERENCIA', '100.00')",
      [m.empresa, pagoId],
    );
    await dueno.query("commit");
  });
  afterAll(async () => {
    await dueno.end();
    await propia.destruir();
  });

  const factura = (mundo: Mundo = m, prov: string = proveedor): Promise<string> =>
    comprobanteDeBase(dueno, mundo, prov);

  type Datos = Partial<{
    mundo: Mundo;
    comprobante: string | null;
    pago: string | null;
    nombre: string;
    tipo: string;
    tamano: number;
    huella: string;
    clave: string;
    idempotencia: string;
    persona: string;
  }>;
  /** Una subida pedida (devuelve su id y la clave del pendiente, que lleva empresa e id). */
  const subida = async (s: SesionDePrueba, comprobante: string | null, d: Datos = {}) => {
    const mundo = d.mundo ?? m;
    const id = randomUUID();
    const r = await s.intentar(
      `insert into subida_de_archivo (id, empresa_id, comprobante_id, pago_id, nombre_original, tipo_de_contenido, tamano_declarado, huella_sha256, clave_pendiente, clave_idempotencia, creada_por)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) returning id`,
      [
        id,
        mundo.empresa,
        d.comprobante === undefined ? comprobante : d.comprobante,
        d.pago ?? null,
        d.nombre ?? "Factura 0001-00001234.pdf",
        d.tipo ?? "application/pdf",
        d.tamano ?? 2048,
        d.huella ?? huella("contenido"),
        d.clave ?? `pendientes/${mundo.empresa}/${id}`,
        d.idempotencia ?? `subida-${randomUUID()}`,
        d.persona ?? mundo.persona,
      ],
    );
    return { id, r };
  };
  /** El adjunto confirmado de una subida (los datos se copian de lo pedido, salvo lo que el caso cambie). */
  const adjunto = (
    s: SesionDePrueba,
    subidaId: string,
    comprobante: string | null,
    d: Datos = {},
  ): Promise<Intento> => {
    const mundo = d.mundo ?? m;
    const id = randomUUID();
    return s.intentar(
      `insert into archivo_adjunto (id, empresa_id, subida_id, comprobante_id, pago_id, nombre_original, tipo_de_contenido, tamano_en_bytes, huella_sha256, clave_del_objeto, registrado_por)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) returning id`,
      [
        id,
        mundo.empresa,
        subidaId,
        d.comprobante === undefined ? comprobante : d.comprobante,
        d.pago ?? null,
        d.nombre ?? "Factura 0001-00001234.pdf",
        d.tipo ?? "application/pdf",
        d.tamano ?? 2048,
        d.huella ?? huella("contenido"),
        d.clave ?? `archivos/${mundo.empresa}/${id}`,
        d.persona ?? mundo.persona,
      ],
    );
  };
  /** Subida + adjunto de un tirón; devuelve el id del adjunto. */
  const completo = async (
    s: SesionDePrueba,
    comprobante: string | null,
    d: Datos = {},
  ): Promise<string> => {
    const u = await subida(s, comprobante, d);
    acepta(u.r);
    return idDe(await adjunto(s, u.id, comprobante, d));
  };
  const espejo = (
    s: SesionDePrueba,
    original: string,
    comprobante: string | null,
    d: Datos & { motivo?: string } = {},
  ): Promise<Intento> =>
    s.intentar(
      `insert into archivo_adjunto (id, empresa_id, comprobante_id, pago_id, nombre_original, tipo_de_contenido, tamano_en_bytes, huella_sha256, clave_del_objeto, anula_a, motivo_de_anulacion, registrado_por)
       select $1, empresa_id, $3, $4, nombre_original, tipo_de_contenido, tamano_en_bytes, huella_sha256, clave_del_objeto, id, $5, $6 from archivo_adjunto where id = $2 returning id`,
      [
        randomUUID(),
        original,
        comprobante,
        d.pago ?? null,
        d.motivo ?? "Archivo equivocado",
        d.persona ?? m.persona,
      ],
    );

  it("alta feliz: la subida pedida y el adjunto confirmado (a una factura y a un pago)", async () => {
    const f = await factura();
    await conAppDe(b(), m, async (s) => {
      acepta((await subida(s, f)).r);
      await completo(s, f);
      await completo(s, null, { pago: pagoId });
    });
  });

  it("aislamiento por la base: ni la clave del pendiente ni la del objeto pueden ser de otra empresa o de otro id", async () => {
    const f = await factura();
    await conAppDe(b(), m, async (s) => {
      const ajena = `pendientes/${otra.empresa}/${randomUUID()}`;
      expect(restriccion((await subida(s, f, { clave: ajena })).r)).toBe(
        "subida_clave_pendiente_ck",
      );
      expect(
        restriccion((await subida(s, f, { clave: `pendientes/${m.empresa}/${randomUUID()}` })).r),
      ).toBe("subida_clave_pendiente_ck");
      const u = await subida(s, f);
      acepta(u.r);
      expect(
        restriccion(
          await adjunto(s, u.id, f, { clave: `archivos/${otra.empresa}/${randomUUID()}` }),
        ),
      ).toBe("adjunto_clave_ck");
      expect(
        restriccion(await adjunto(s, u.id, f, { clave: `archivos/${m.empresa}/${randomUUID()}` })),
      ).toBe("adjunto_clave_ck");
    });
  });

  it("aislamiento: lo de una empresa no se ve ni cuenta para la otra, y no se cuelga un adjunto de la factura de otra empresa", async () => {
    const f = await factura();
    const deOtra = await factura(otra, proveedorDeOtra);
    await conAppDe(b(), m, async (s) => {
      const id = await completo(s, f);
      expect((await s.intentar("select 1 from archivo_adjunto where id = $1", [id])).ok).toBe(true);
      expect(
        await s
          .intentar("select 1 from archivo_adjunto where id = $1", [id])
          .then((r) => (r.ok ? r.filas : -1)),
      ).toBe(1);
      expect((await subida(s, deOtra)).r.ok).toBe(false);
      expect((await s.confirmar()).ok).toBe(true);
    });
    await conAppDe(b(), otra, async (s) => {
      const visibles = await s.intentar(
        "select count(*)::int as n from archivo_adjunto where comprobante_id <> $1",
        [deOtra],
      );
      expect(visibles.ok && visibles.rows[0]?.["n"]).toBe(0);
      expect(restriccion((await subida(s, f, { mundo: otra })).r)).toBe(
        "subida_de_archivo_comprobante_fkey",
      );
      // El tope de 10 de una empresa no se come el cupo de la otra.
      for (let i = 0; i < 10; i++) await completo(s, deOtra, { mundo: otra });
    });
  });

  it("el adjunto es lo que se pidió subir: objetivo, nombre, tipo, tamaño y huella", async () => {
    const f = await factura();
    const otraFactura = await factura();
    await conAppDe(b(), m, async (s) => {
      const u = await subida(s, f);
      acepta(u.r);
      expect((await adjunto(s, u.id, f, { tamano: 4096 })).ok).toBe(false);
      expect((await adjunto(s, u.id, f, { huella: huella("otro") })).ok).toBe(false);
      expect((await adjunto(s, u.id, f, { nombre: "Otro.pdf" })).ok).toBe(false);
      expect((await adjunto(s, u.id, f, { tipo: "image/png" })).ok).toBe(false);
      expect((await adjunto(s, u.id, otraFactura)).ok).toBe(false);
      expect((await adjunto(s, u.id, null, { pago: pagoId })).ok).toBe(false);
      acepta(await adjunto(s, u.id, f));
    });
  });

  it("datos inválidos: más de 10 MB, tipo no permitido, huella mal formada, nombre fuera de la lista, sin objetivo o con dos", async () => {
    const f = await factura();
    await conAppDe(b(), m, async (s) => {
      expect(restriccion((await subida(s, f, { tamano: 10 * 1024 * 1024 })).r)).toBe("aceptado");
      expect(restriccion((await subida(s, f, { tamano: 10 * 1024 * 1024 + 1 })).r)).toBe(
        "subida_tamano_ck",
      );
      expect(restriccion((await subida(s, f, { tamano: 0 })).r)).toBe("subida_tamano_ck");
      expect(restriccion((await subida(s, f, { tipo: "application/x-msdownload" })).r)).toBe(
        "subida_tipo_ck",
      );
      expect(restriccion((await subida(s, f, { tipo: "text/html" })).r)).toBe("subida_tipo_ck");
      expect(restriccion((await subida(s, f, { huella: "XYZ" })).r)).toBe("subida_huella_ck");
      expect(restriccion((await subida(s, f, { nombre: "<script>.pdf" })).r)).toBe(
        "subida_nombre_ck",
      );
      expect(restriccion((await subida(s, f, { nombre: "a".repeat(141) })).r)).toBe(
        "subida_nombre_ck",
      );
      expect(restriccion((await subida(s, f, { nombre: "a".repeat(140) })).r)).toBe("aceptado");
      expect(restriccion((await subida(s, f, { idempotencia: "corta" })).r)).toBe(
        "subida_clave_ck",
      );
      expect(restriccion((await subida(s, null)).r)).toBe("subida_de_archivo_objetivo_ck");
      expect(restriccion((await subida(s, f, { pago: pagoId })).r)).toBe(
        "subida_de_archivo_objetivo_ck",
      );
    });
  });

  it("idempotencia: la misma subida confirmada dos veces deja UNA fila (la segunda choca con la única), y la misma clave de subida no se repite", async () => {
    const f = await factura();
    await conAppDe(b(), m, async (s) => {
      const u = await subida(s, f, { idempotencia: "subida-repetida-0123456789" });
      acepta(u.r);
      acepta(await adjunto(s, u.id, f));
      expect(restriccion(await adjunto(s, u.id, f))).toBe("archivo_adjunto_subida_uk");
      expect(
        restriccion((await subida(s, f, { idempotencia: "subida-repetida-0123456789" })).r),
      ).toBe("subida_de_archivo_clave_uk");
    });
  });

  it("tope de 10 adjuntos vigentes por objetivo: el 11.º se rechaza, anular uno libera el cupo y otro objetivo tiene el suyo", async () => {
    const f = await factura();
    const g = await factura();
    await conAppDe(b(), m, async (s) => {
      const ids: string[] = [];
      for (let i = 0; i < 10; i++) ids.push(await completo(s, f));
      const u = await subida(s, f);
      acepta(u.r);
      expect((await adjunto(s, u.id, f)).ok).toBe(false);
      acepta(await espejo(s, ids[0] as string, f));
      acepta(await adjunto(s, u.id, f));
      const v = await subida(s, f);
      acepta(v.r);
      expect((await adjunto(s, v.id, f)).ok).toBe(false);
      await completo(s, g);
    });
  });

  it("concurrencia: dos confirmaciones a la vez con un solo cupo libre, entra una (la otra espera el bloqueo del objetivo y recibe el tope)", async () => {
    const f = await factura();
    await conAppDe(b(), m, async (s) => {
      for (let i = 0; i < 9; i++) await completo(s, f);
      expect((await s.confirmar()).ok).toBe(true);
    });
    await conAppDe(b(), m, async (s1) => {
      await conAppDe(b(), m, async (s2) => {
        const u1 = await subida(s1, f);
        const u2 = await subida(s2, f);
        acepta(u1.r);
        acepta(u2.r);
        // Las dos subidas viven en transacciones distintas: se confirman para que la otra sesión las vea.
        expect((await s1.confirmar()).ok).toBe(true);
        expect((await s2.confirmar()).ok).toBe(true);
      });
    });
    await conAppDe(b(), m, async (s1) => {
      await conAppDe(b(), m, async (s2) => {
        const pendientes = await s1.intentar(
          "select id from subida_de_archivo where comprobante_id = $1 and id not in (select subida_id from archivo_adjunto where subida_id is not null) order by id",
          [f],
        );
        expect(pendientes.ok).toBe(true);
        const [a, c] = pendientes.ok ? pendientes.rows.map((x) => String(x["id"])) : [];
        acepta(await adjunto(s1, a as string, f));
        const segunda = adjunto(s2, c as string, f);
        expect(await esperarBloqueo(dueno, s2.pid)).toBe(true);
        expect((await s1.confirmar()).ok).toBe(true);
        const perdedora = await segunda;
        expect(perdedora.ok).toBe(false);
        expect(!perdedora.ok && perdedora.mensaje).toContain("10 adjuntos vigentes");
      });
    });
    await conAppDe(b(), m, async (s) => {
      const n = await s.intentar(
        "select count(*)::int as n from archivo_adjunto where comprobante_id = $1 and anula_a is null",
        [f],
      );
      expect(n.ok && n.rows[0]?.["n"]).toBe(10);
    });
  });

  it("solo inserción: no se edita ni se borra un adjunto ni una subida (la aplicación no tiene el privilegio)", async () => {
    const f = await factura();
    await conAppDe(b(), m, async (s) => {
      const u = await subida(s, f);
      acepta(u.r);
      const id = idDe(await adjunto(s, u.id, f));
      denegado(
        await s.intentar("update archivo_adjunto set nombre_original = 'x' where id = $1", [id]),
      );
      denegado(await s.intentar("delete from archivo_adjunto where id = $1", [id]));
      denegado(
        await s.intentar("update subida_de_archivo set tamano_declarado = 1 where id = $1", [u.id]),
      );
      denegado(await s.intentar("delete from subida_de_archivo where id = $1", [u.id]));
      denegado(await s.intentar("truncate archivo_adjunto"));
    });
    // Ni el dueño de la base: los disparadores frenan también el borrado y el truncado.
    const frenado = await dueno.query("delete from archivo_adjunto").then(
      () => null,
      (e: unknown) => e as { message?: string },
    );
    expect(frenado).not.toBeNull();
    const truncado = await dueno.query("truncate archivo_adjunto").then(
      () => null,
      (e: unknown) => e as { message?: string },
    );
    expect(truncado).not.toBeNull();
  });

  it("anular: una sola vez, solo un original, del mismo objetivo y con motivo; el espejo repite lo del original", async () => {
    const f = await factura();
    const g = await factura();
    await conAppDe(b(), m, async (s) => {
      const id = await completo(s, f);
      expect((await espejo(s, id, g)).ok).toBe(false);
      expect((await espejo(s, id, null, { pago: pagoId })).ok).toBe(false);
      expect(restriccion(await espejo(s, id, f, { motivo: "" }))).toBe("adjunto_motivo_ck");
      const e = idDe(await espejo(s, id, f));
      // La segunda anulación del mismo original la frena el disparador (antes que la única).
      expect((await espejo(s, id, f)).ok).toBe(false);
      expect((await espejo(s, e, f)).ok).toBe(false);
      const sinOriginal = await s.intentar(
        `insert into archivo_adjunto (id, empresa_id, comprobante_id, nombre_original, tipo_de_contenido, tamano_en_bytes, huella_sha256, clave_del_objeto, anula_a, motivo_de_anulacion, registrado_por)
         values ($1, $2, $3, 'x.pdf', 'application/pdf', 1, $4, $5, $6, 'Motivo', $7)`,
        [
          randomUUID(),
          m.empresa,
          f,
          huella("x"),
          `archivos/${m.empresa}/${randomUUID()}`,
          randomUUID(),
          m.persona,
        ],
      );
      expect(sinOriginal.ok).toBe(false);
    });
  });

  it("el original exige su subida y el espejo no la lleva; los dos son de la persona del contexto", async () => {
    const f = await factura();
    await conAppDe(b(), m, async (s) => {
      const sinSubida = await s.intentar(
        `insert into archivo_adjunto (id, empresa_id, comprobante_id, nombre_original, tipo_de_contenido, tamano_en_bytes, huella_sha256, clave_del_objeto, registrado_por)
         values ($1, $2, $3, 'x.pdf', 'application/pdf', 1, $4, $5, $6)`,
        [randomUUID(), m.empresa, f, huella("x"), "archivos/x/x", m.persona],
      );
      expect(sinSubida.ok).toBe(false);
      const u = await subida(s, f);
      acepta(u.r);
      denegado(await adjunto(s, u.id, f, { persona: otra.persona }));
      denegado((await subida(s, f, { persona: otra.persona })).r);
    });
  });

  describe("reversión", () => {
    const REVERSION = "reversiones/0195_revertir_adjuntos_de_compras.sql";
    const MIGRACION = "0195_adjuntos_de_compras.sql";
    const TABLAS = ["subida_de_archivo", "archivo_adjunto"];
    const foto = async (c: pg.Client): Promise<string> => {
      const tablas = await c.query(
        "select table_name from information_schema.tables where table_schema = 'public' and table_name = any($1) order by 1",
        [TABLAS],
      );
      const funciones = await c.query(
        "select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'archivo_adjunto_validar_alta'",
      );
      return JSON.stringify([tablas.rows, funciones.rows]);
    };

    it("sin datos revierte y la migración se puede volver a aplicar con el mismo resultado", async () => {
      const aparte = await crearBaseAparte(base as NonNullable<typeof base>);
      const c = new pg.Client({ connectionString: aparte.base.dueno });
      await c.connect();
      try {
        const con = await foto(c);
        const reversion = await readFile(join(CARPETA_DE_MIGRACIONES, REVERSION), "utf8");
        const migracion = await readFile(join(CARPETA_DE_MIGRACIONES, MIGRACION), "utf8");
        // Los pedidos de pago (0196) apuntan a los adjuntos: se bajan antes.
        await c.query(
          await readFile(
            join(CARPETA_DE_MIGRACIONES, "reversiones/0196_revertir_pedidos_de_pago.sql"),
            "utf8",
          ),
        );
        await c.query(reversion);
        expect(await foto(c)).toBe("[[],[]]");
        expect(
          (await c.query("select 1 from public.migracion where nombre = $1", [MIGRACION])).rowCount,
        ).toBe(0);
        await c.query(reversion).then(
          () => expect.unreachable("revertir sin las tablas tiene que avisar"),
          (error: unknown) => expect((error as { code?: string }).code).toBe("55000"),
        );
        await c.query(migracion);
        expect(await foto(c)).toBe(con);
      } finally {
        await c.end();
        await aparte.destruir();
      }
    });

    it("con un adjunto FRENA (55000) y no cambia nada", async () => {
      const aparte = await crearBaseAparte(base as NonNullable<typeof base>);
      const c = new pg.Client({ connectionString: aparte.base.dueno });
      await c.connect();
      try {
        const mundo = await crearMundo(c);
        const prov = await proveedorDeBase(c, mundo);
        const f = await comprobanteDeBase(c, mundo, prov);
        await conAppDe(aparte.base, mundo, async (s) => {
          const id = randomUUID();
          acepta(
            await s.intentar(
              `insert into subida_de_archivo (id, empresa_id, comprobante_id, nombre_original, tipo_de_contenido, tamano_declarado, huella_sha256, clave_pendiente, clave_idempotencia, creada_por)
               values ($1, $2, $3, 'x.pdf', 'application/pdf', 10, $4, $5, $6, $7)`,
              [
                id,
                mundo.empresa,
                f,
                huella("x"),
                `pendientes/${mundo.empresa}/${id}`,
                `subida-${randomUUID()}`,
                mundo.persona,
              ],
            ),
          );
          expect((await s.confirmar()).ok).toBe(true);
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
