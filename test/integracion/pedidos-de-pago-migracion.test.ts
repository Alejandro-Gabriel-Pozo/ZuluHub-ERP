import { createHash, randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { emailDeContactoDesdeTexto } from "../../src/primitivas/contacto/email";
import { comprobanteDeBase, proveedorDeBase } from "./compras-apoyo";
import { crearBaseAparte } from "./entorno";
import { acepta, conAppDe, crearMundo, denegado, type Mundo } from "./fiscal-apoyo";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";
import { esperarBloqueo, type Intento, type SesionDePrueba } from "./sesiones";

/**
 * Migración 0193 (pedido de pago a Administración Central): destinatario, pedido, líneas, archivos y envíos. SQL directo con el rol de la aplicación sobre una base propia.
 * Previene: un pedido sin líneas o con un total que no es la suma de lo pedido (también una línea agregada después), pedir una factura anulada o una nota de crédito, dos envíos exitosos del mismo
 * pedido, pasar los 28 MB de archivos, un archivo de una factura que no está en el pedido o de un pago, un token repetido entre empresas, dos pedidos con las mismas facturas que se traban, la dirección del
 * destinatario distinta de la regla de la primitiva, editar o borrar, ver lo de otra empresa y una reversión que descarta datos.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const sha = (t: string): string => createHash("sha256").update(t).digest("hex");
const token = (): string => randomBytes(16).toString("hex");

describe.skipIf(base === null)("migración 0193: pedidos de pago (SQL directo)", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let dueno: pg.Client;
  let m: Mundo;
  let otra: Mundo;
  let proveedor: string;
  let pagoId: string;
  const b = () => propia.base;
  const restriccion = (r: Intento) => (r.ok ? "aceptado" : r.restriccion);
  const mensaje = (r: Intento) => (r.ok ? "" : r.mensaje);

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    m = await crearMundo(dueno);
    otra = await crearMundo(dueno);
    proveedor = await proveedorDeBase(dueno, m);
    pagoId = randomUUID();
    await dueno.query("begin");
    await dueno.query(
      `insert into pago_a_proveedor (id, empresa_id, proveedor_id, tipo, fecha_de_pago, importe, clave_idempotencia, huella, registrado_por)
       values ($1, $2, $3, 'PAGO', '2026-10-10', '100.00', $4, $5, $6)`,
      [pagoId, m.empresa, proveedor, `clave-${randomUUID()}`, sha(pagoId), m.persona],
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

  const factura = (
    mundo: Mundo = m,
    prov: string = proveedor,
    extra: Parameters<typeof comprobanteDeBase>[3] = {},
  ): Promise<string> => comprobanteDeBase(dueno, mundo, prov, extra);

  type PedidoDe = Partial<{
    mundo: Mundo;
    destinatario: string;
    total: string;
    token: string | null;
    clave: string;
    persona: string;
  }>;
  const pedido = (s: SesionDePrueba, d: PedidoDe = {}): Promise<Intento & { id?: string }> => {
    const id = randomUUID();
    return s
      .intentar(
        `insert into pedido_de_pago (id, empresa_id, destinatario, token_de_respuesta, total, clave_idempotencia, huella, registrado_por)
         values ($1, $2, $3, $4, $5, $6, $7, $8) returning id`,
        [
          id,
          (d.mundo ?? m).empresa,
          d.destinatario ?? "administracion@hotel.test",
          d.token === undefined ? token() : d.token,
          d.total ?? "1000.00",
          d.clave ?? `pedido-${randomUUID()}`,
          sha(id),
          d.persona ?? (d.mundo ?? m).persona,
        ],
      )
      .then((r) => ({ ...r, id }));
  };
  const linea = (
    s: SesionDePrueba,
    pedidoId: string,
    numero: number,
    comprobante: string,
    importe = "1000.00",
    mundo: Mundo = m,
  ): Promise<Intento> =>
    s.intentar(
      "insert into pedido_de_pago_factura (empresa_id, pedido_id, numero, comprobante_id, importe_pedido) values ($1, $2, $3, $4, $5)",
      [mundo.empresa, pedidoId, numero, comprobante, importe],
    );
  const espejo = (
    s: SesionDePrueba,
    original: string,
    total = "1000.00",
    destinatario = "administracion@hotel.test",
  ): Promise<Intento> =>
    s.intentar(
      `insert into pedido_de_pago (id, empresa_id, destinatario, total, clave_idempotencia, huella, anula_a, motivo_de_anulacion, registrado_por)
       values ($1, $2, $3, $4, $5, $6, $7, 'Se pidió por error', $8)`,
      [
        randomUUID(),
        m.empresa,
        destinatario,
        total,
        `espejo-${randomUUID()}`,
        sha(original),
        original,
        m.persona,
      ],
    );
  /** Un pedido completo de una factura, ya confirmado; devuelve su id. */
  const completo = async (comprobante: string, importe = "1000.00"): Promise<string> => {
    let id = "";
    await conAppDe(b(), m, async (s) => {
      const p = await pedido(s, { total: importe });
      acepta(p);
      id = p.id as string;
      acepta(await linea(s, id, 1, comprobante, importe));
      acepta(await s.confirmar());
    });
    return id;
  };
  /** Un adjunto (subida + adjunto) de una factura, confirmado. Devuelve su id. */
  const adjuntoDe = async (
    comprobante: string | null,
    tamano: number,
    pago: string | null = null,
  ): Promise<string> => {
    let adjunto = "";
    await conAppDe(b(), m, async (s) => {
      const subida = randomUUID();
      adjunto = randomUUID();
      const nombre = "Factura.pdf";
      const h = sha(adjunto);
      acepta(
        await s.intentar(
          `insert into subida_de_archivo (id, empresa_id, comprobante_id, pago_id, nombre_original, tipo_de_contenido, tamano_declarado, huella_sha256, clave_pendiente, clave_idempotencia, creada_por)
         values ($1, $2, $3, $4, $5, 'application/pdf', $6, $7, $8, $9, $10)`,
          [
            subida,
            m.empresa,
            comprobante,
            pago,
            nombre,
            tamano,
            h,
            `pendientes/${m.empresa}/${subida}`,
            `subida-${randomUUID()}`,
            m.persona,
          ],
        ),
      );
      acepta(
        await s.intentar(
          `insert into archivo_adjunto (id, empresa_id, subida_id, comprobante_id, pago_id, nombre_original, tipo_de_contenido, tamano_en_bytes, huella_sha256, clave_del_objeto, registrado_por)
         values ($1, $2, $3, $4, $5, $6, 'application/pdf', $7, $8, $9, $10)`,
          [
            adjunto,
            m.empresa,
            subida,
            comprobante,
            pago,
            nombre,
            tamano,
            h,
            `archivos/${m.empresa}/${adjunto}`,
            m.persona,
          ],
        ),
      );
      acepta(await s.confirmar());
    });
    return adjunto;
  };
  const archivo = (
    s: SesionDePrueba,
    pedidoId: string,
    adjunto: string,
    tamano: number,
  ): Promise<Intento> =>
    s.intentar(
      "insert into pedido_de_pago_archivo (empresa_id, pedido_id, adjunto_id, tamano_en_bytes) values ($1, $2, $3, $4)",
      [m.empresa, pedidoId, adjunto, tamano],
    );

  it("pedido feliz: cabecera, líneas, archivo, destinatario y envío; la confirmación pasa", async () => {
    const f1 = await factura();
    const f2 = await factura();
    const a = await adjuntoDe(f1, 5000);
    await conAppDe(b(), m, async (s) => {
      const p = await pedido(s, { total: "1500.50" });
      acepta(p);
      acepta(await linea(s, p.id as string, 1, f1, "1000.00"));
      acepta(await linea(s, p.id as string, 2, f2, "500.50"));
      acepta(await archivo(s, p.id as string, a, 5000));
      acepta(
        await s.intentar(
          "insert into destinatario_de_pedidos (empresa_id, version, direccion, cargado_por) values ($1, 1, 'central@hotel.test', $2) on conflict do nothing",
          [m.empresa, m.persona],
        ),
      );
      acepta(
        await s.intentar(
          "insert into envio_de_pedido (empresa_id, pedido_id, intento, resultado, message_id) values ($1, $2, 1, 'ENVIADO', '<abc@send.test>')",
          [m.empresa, p.id],
        ),
      );
      expect((await s.confirmar()).ok).toBe(true);
    });
  });

  it("total y líneas en la base: sin líneas, total que no cierra y línea agregada después fallan AL CONFIRMAR", async () => {
    const f = await factura();
    await conAppDe(b(), m, async (s) => {
      acepta(await pedido(s));
      const c = await s.confirmar();
      expect(c.ok).toBe(false);
      expect(mensaje(c)).toContain("al menos una factura");
    });
    await conAppDe(b(), m, async (s) => {
      const p = await pedido(s, { total: "999.00" });
      acepta(await linea(s, p.id as string, 1, f, "1000.00"));
      expect((await s.confirmar()).ok).toBe(false);
    });
    const ok = await completo(await factura());
    await conAppDe(b(), m, async (s) => {
      acepta(await linea(s, ok, 2, f, "10.00"));
      expect((await s.confirmar()).ok).toBe(false);
    });
  });

  it("el espejo anula una vez, repite destinatario e importe y no lleva facturas", async () => {
    const original = await completo(await factura());
    await conAppDe(b(), m, async (s) => {
      expect((await espejo(s, original, "1.00")).ok).toBe(false);
      expect((await espejo(s, original, "1000.00", "otra@hotel.test")).ok).toBe(false);
      acepta(await espejo(s, original));
      expect((await s.confirmar()).ok).toBe(true);
    });
    await conAppDe(b(), m, async (s) => {
      expect((await espejo(s, original)).ok).toBe(false);
    });
  });

  it("no se pide una factura anulada ni una nota de crédito", async () => {
    const anulada = await factura();
    await dueno.query(
      "update comprobante_de_proveedor set estado = 'ANULADO', anulado_por = $2, anulado_en = now(), motivo_de_anulacion = 'Error de carga' where id = $1",
      [anulada, m.persona],
    );
    const nota = await factura(m, proveedor, { tipo: "NOTA_CREDITO_A" });
    await conAppDe(b(), m, async (s) => {
      const p = await pedido(s);
      acepta(p);
      expect(mensaje(await linea(s, p.id as string, 1, anulada))).toContain(
        "anulado ni de una nota de crédito",
      );
      expect((await linea(s, p.id as string, 1, nota)).ok).toBe(false);
    });
  });

  it("un solo envío exitoso por pedido: el segundo ENVIADO choca, los fallos se registran y ENVIADO exige el message-id", async () => {
    const id = await completo(await factura());
    await conAppDe(b(), m, async (s) => {
      acepta(
        await s.intentar(
          "insert into envio_de_pedido (empresa_id, pedido_id, intento, resultado, motivo) values ($1, $2, 1, 'FALLO_REINTENTABLE', 'Tiempo agotado')",
          [m.empresa, id],
        ),
      );
      acepta(
        await s.intentar(
          "insert into envio_de_pedido (empresa_id, pedido_id, intento, resultado, message_id) values ($1, $2, 2, 'ENVIADO', '<uno@send.test>')",
          [m.empresa, id],
        ),
      );
      expect(
        restriccion(
          await s.intentar(
            "insert into envio_de_pedido (empresa_id, pedido_id, intento, resultado, message_id) values ($1, $2, 3, 'ENVIADO', '<dos@send.test>')",
            [m.empresa, id],
          ),
        ),
      ).toBe("envio_de_pedido_enviado_uk");
      expect(
        restriccion(
          await s.intentar(
            "insert into envio_de_pedido (empresa_id, pedido_id, intento, resultado) values ($1, $2, 4, 'ENVIADO')",
            [m.empresa, id],
          ),
        ),
      ).toBe("envio_enviado_ck");
      expect(
        restriccion(
          await s.intentar(
            "insert into envio_de_pedido (empresa_id, pedido_id, intento, resultado, message_id) values ($1, $2, 2, 'FALLO_DEFINITIVO', null)",
            [m.empresa, id],
          ),
        ),
      ).toBe("envio_de_pedido_intento_uk");
    });
  });

  it("concurrencia: dos reintentos del trabajo registran ENVIADO a la vez, queda UNO", async () => {
    const id = await completo(await factura());
    await conAppDe(b(), m, async (s1) => {
      await conAppDe(b(), m, async (s2) => {
        acepta(
          await s1.intentar(
            "insert into envio_de_pedido (empresa_id, pedido_id, intento, resultado, message_id) values ($1, $2, 1, 'ENVIADO', '<a@send.test>')",
            [m.empresa, id],
          ),
        );
        const segundo = s2.directo(
          "insert into envio_de_pedido (empresa_id, pedido_id, intento, resultado, message_id) values ($1, $2, 2, 'ENVIADO', '<b@send.test>')",
          [m.empresa, id],
        );
        expect(await esperarBloqueo(dueno, s2.pid)).toBe(true);
        expect((await s1.confirmar()).ok).toBe(true);
        expect(restriccion(await segundo)).toBe("envio_de_pedido_enviado_uk");
      });
    });
  });

  it("idempotencia: la misma clave de pedido dos veces no duplica y el token no se repite ni entre empresas", async () => {
    const f = await factura();
    const t = token();
    await conAppDe(b(), m, async (s) => {
      const p = await pedido(s, { clave: "pedido-repetido-0123456789", token: t });
      acepta(p);
      expect(restriccion(await pedido(s, { clave: "pedido-repetido-0123456789" }))).toBe(
        "pedido_de_pago_clave_uk",
      );
      expect(restriccion(await pedido(s, { token: t }))).toBe("pedido_de_pago_token_uk");
      expect(restriccion(await pedido(s, { token: "no-es-un-token" }))).toBe("pedido_token_ck");
      acepta(await linea(s, p.id as string, 1, f));
      expect((await s.confirmar()).ok).toBe(true);
    });
    await conAppDe(b(), otra, async (s) => {
      expect(restriccion(await pedido(s, { mundo: otra, token: t }))).toBe(
        "pedido_de_pago_token_uk",
      );
    });
  });

  it("archivos: solo adjuntos vigentes de facturas del pedido, con su tamaño y hasta 28 MB en total", async () => {
    const f = await factura();
    const fuera = await factura();
    const grandes = [
      await adjuntoDe(f, 10485760),
      await adjuntoDe(f, 10485760),
      await adjuntoDe(f, 10485760),
    ];
    const pequeno = await adjuntoDe(f, 1000);
    const deFactura = await adjuntoDe(fuera, 1000);
    const deUnPago = await adjuntoDe(null, 1000, pagoId);
    const id = await completo(f);
    await conAppDe(b(), m, async (s) => {
      acepta(await archivo(s, id, grandes[0] as string, 10485760));
      acepta(await archivo(s, id, grandes[1] as string, 10485760));
      expect(mensaje(await archivo(s, id, grandes[2] as string, 10485760))).toContain(
        "superan 28 MB",
      );
      acepta(await archivo(s, id, pequeno, 1000));
      expect(mensaje(await archivo(s, id, deFactura, 1000))).toContain(
        "vigente de una factura del pedido",
      );
      expect((await archivo(s, id, deUnPago, 1000)).ok).toBe(false);
      expect(mensaje(await archivo(s, id, grandes[0] as string, 5))).not.toBe("");
    });
  });

  it("dos pedidos con las mismas facturas en el MISMO orden no se traban: el segundo espera y los dos terminan", async () => {
    const f1 = await factura();
    const f2 = await factura();
    const [primera, segunda] = [f1, f2].sort();
    await conAppDe(b(), m, async (s1) => {
      await conAppDe(b(), m, async (s2) => {
        const p1 = await pedido(s1, { total: "2000.00" });
        const p2 = await pedido(s2, { total: "2000.00" });
        acepta(await linea(s1, p1.id as string, 1, primera as string));
        const espera = linea(s2, p2.id as string, 1, primera as string);
        expect(await esperarBloqueo(dueno, s2.pid)).toBe(true);
        acepta(await linea(s1, p1.id as string, 2, segunda as string));
        expect((await s1.confirmar()).ok).toBe(true);
        acepta(await espera);
        acepta(await linea(s2, p2.id as string, 2, segunda as string));
        expect((await s2.confirmar()).ok).toBe(true);
      });
    });
  });

  it("destinatario: versiones 1, 2, 3 sin saltos (dos a la vez no pasan), dirección con la regla de la primitiva", async () => {
    await conAppDe(b(), otra, async (s1) => {
      await conAppDe(b(), otra, async (s2) => {
        const alta = (s: SesionDePrueba, v: number, d = "central@hotel.test") =>
          s.directo(
            "insert into destinatario_de_pedidos (empresa_id, version, direccion, cargado_por) values ($1, $2, $3, $4)",
            [otra.empresa, v, d, otra.persona],
          );
        acepta(await alta(s1, 1));
        const segundo = alta(s2, 1);
        expect(await esperarBloqueo(dueno, s2.pid)).toBe(true);
        expect((await s1.confirmar()).ok).toBe(true);
        expect((await segundo).ok).toBe(false);
      });
    });
    await conAppDe(b(), otra, async (s) => {
      const alta = (v: number, d: string) =>
        s.intentar(
          "insert into destinatario_de_pedidos (empresa_id, version, direccion, cargado_por) values ($1, $2, $3, $4)",
          [otra.empresa, v, d, otra.persona],
        );
      expect(mensaje(await alta(3, "a@b.test"))).toContain("sin saltos");
      acepta(await alta(2, "a@b.test"));
    });
    // La base y la primitiva aceptan y rechazan lo mismo.
    for (const texto of [
      "a@b",
      "centro@hotel.com",
      "centro",
      "@hotel.com",
      "centro@",
      "cen tro@hotel.com",
      "Centro@Hotel.com",
      `${"a".repeat(250)}@b.c`,
      "a@b\u0007c",
    ]) {
      const primitiva = emailDeContactoDesdeTexto(texto);
      const enBase = await conAppDe(b(), otra, async (s) =>
        s.intentar(
          "insert into destinatario_de_pedidos (empresa_id, version, direccion, cargado_por) select $1, coalesce(max(version), 0) + 1, $2, $3 from destinatario_de_pedidos where empresa_id = $1",
          [otra.empresa, texto, otra.persona],
        ),
      );
      // La primitiva normaliza (minúsculas, recorte) antes de guardar: la base solo recibe lo ya normalizado.
      const normalizado = primitiva.ok ? primitiva.valor : texto;
      const enBaseNormalizado = primitiva.ok
        ? await conAppDe(b(), otra, async (s) =>
            s.intentar(
              "insert into destinatario_de_pedidos (empresa_id, version, direccion, cargado_por) select $1, coalesce(max(version), 0) + 1, $2, $3 from destinatario_de_pedidos where empresa_id = $1",
              [otra.empresa, normalizado, otra.persona],
            ),
          )
        : enBase;
      expect(enBaseNormalizado.ok, `«${texto}»`).toBe(primitiva.ok);
    }
  });

  it("aislamiento y solo inserción: la otra empresa no ve nada, y nadie edita ni borra", async () => {
    const id = await completo(await factura());
    await conAppDe(b(), otra, async (s) => {
      for (const tabla of [
        "pedido_de_pago",
        "pedido_de_pago_factura",
        "pedido_de_pago_archivo",
        "envio_de_pedido",
      ]) {
        const r = await s.intentar(
          `select count(*)::int as n from ${tabla} where empresa_id = $1`,
          [m.empresa],
        );
        expect(r.ok && r.rows[0]?.["n"], tabla).toBe(0);
      }
    });
    await conAppDe(b(), m, async (s) => {
      denegado(await s.intentar("update pedido_de_pago set total = 1 where id = $1", [id]));
      denegado(await s.intentar("delete from pedido_de_pago where id = $1", [id]));
      denegado(await s.intentar("delete from pedido_de_pago_factura where pedido_id = $1", [id]));
      denegado(await s.intentar("truncate pedido_de_pago"));
      denegado((await pedido(s, { persona: otra.persona })) as Intento);
    });
    expect(
      await dueno.query("delete from pedido_de_pago").then(
        () => "pasó",
        () => "frenado",
      ),
    ).toBe("frenado");
  });

  describe("reversión", () => {
    const REVERSION = "reversiones/0193_revertir_pedidos_de_pago.sql";
    const MIGRACION = "0193_pedidos_de_pago.sql";
    const TABLAS = [
      "destinatario_de_pedidos",
      "pedido_de_pago",
      "pedido_de_pago_factura",
      "pedido_de_pago_archivo",
      "envio_de_pedido",
    ];
    const FUNCIONES = [
      "pedido_de_pago_validar_alta",
      "pedido_factura_validar_alta",
      "pedido_de_pago_comprobar_total",
      "pedido_archivo_validar_alta",
      "destinatario_validar_alta",
    ];
    const foto = async (c: pg.Client): Promise<string> => {
      const tablas = await c.query(
        "select table_name from information_schema.tables where table_schema = 'public' and table_name = any($1) order by 1",
        [TABLAS],
      );
      const funciones = await c.query(
        "select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = any($1) order by 1",
        [FUNCIONES],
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

    it("con un destinatario FRENA (55000) y no cambia nada", async () => {
      const aparte = await crearBaseAparte(base as NonNullable<typeof base>);
      const c = new pg.Client({ connectionString: aparte.base.dueno });
      await c.connect();
      try {
        const mundo = await crearMundo(c);
        await conAppDe(aparte.base, mundo, async (s) => {
          acepta(
            await s.intentar(
              "insert into destinatario_de_pedidos (empresa_id, version, direccion, cargado_por) values ($1, 1, 'central@hotel.test', $2)",
              [mundo.empresa, mundo.persona],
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
