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
 * Migración 0208 (autenticidad de las respuestas a un pedido de pago). SQL directo con los roles reales sobre una base propia. Previene: un valor de autenticidad fuera de CONFIABLE, DUDOSA y DESCONOCIDA, que lo que se inserta sin el dato nazca CONFIABLE en vez de DESCONOCIDA,
 * cambiar la autenticidad después de guardada (la tabla es de solo inserción, también para el dueño) y una reversión que descarta autenticidades ya registradas.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const sha = (t: string): string => createHash("sha256").update(t).digest("hex");
const DESTINATARIO = "administracion@hotel.test";

describe.skipIf(base === null)(
  "migración 0208: autenticidad de las respuestas (SQL directo)",
  () => {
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
    const SQL_ALTA = (columna: string): string =>
      `insert into respuesta_de_pedido (empresa_id, pedido_id, mensaje_externo, remitente, estado, recibida_en${columna})
     values ($1, $2, $3, $4, 'ASIGNADA', now()${columna === "" ? "" : ", $5"})`;
    const insertar = (
      s: SesionDePrueba,
      pedidoId: string,
      autenticidad?: string,
    ): ReturnType<SesionDePrueba["intentar"]> =>
      s.intentar(
        SQL_ALTA(autenticidad === undefined ? "" : ", autenticidad"),
        [m.empresa, pedidoId, `msg_${randomUUID()}`, DESTINATARIO].concat(
          autenticidad === undefined ? [] : [autenticidad],
        ),
      );

    it("sin dato nace DESCONOCIDA; CONFIABLE, DUDOSA y DESCONOCIDA entran; cualquier otro valor se rechaza", async () => {
      const id = await pedido();
      await conAppDe(b(), m, async (s) => {
        filas(await insertar(s, id), 1);
        for (const valor of ["CONFIABLE", "DUDOSA", "DESCONOCIDA"])
          filas(await insertar(s, id, valor), 1);
        for (const valor of ["confiable", "OK", "", "CONFIABLE "])
          check(await insertar(s, id, valor), "respuesta_autenticidad_ck");
        await s.confirmar();
      });
      const { rows } = await dueno.query(
        "select autenticidad, count(*)::int as n from respuesta_de_pedido where pedido_id = $1 group by autenticidad order by autenticidad",
        [id],
      );
      expect(rows).toEqual([
        { autenticidad: "CONFIABLE", n: 1 },
        { autenticidad: "DESCONOCIDA", n: 2 },
        { autenticidad: "DUDOSA", n: 1 },
      ]);
    });

    it("la autenticidad no se cambia después: sin UPDATE para la aplicación y el dueño tampoco (solo inserción)", async () => {
      const id = await pedido();
      await conAppDe(b(), m, async (s) => {
        filas(await insertar(s, id, "DUDOSA"), 1);
        denegado(await s.intentar("update respuesta_de_pedido set autenticidad = 'CONFIABLE'"));
        await s.confirmar();
      });
      await dueno.query("begin");
      try {
        await dueno
          .query("update respuesta_de_pedido set autenticidad = 'CONFIABLE' where pedido_id = $1", [
            id,
          ])
          .then(
            () => expect.unreachable("el dueño tampoco puede cambiar una respuesta"),
            (error: unknown) => expect(typeof (error as { code?: string }).code).toBe("string"),
          );
      } finally {
        await dueno.query("rollback");
      }
      const { rows } = await dueno.query(
        "select autenticidad from respuesta_de_pedido where pedido_id = $1",
        [id],
      );
      expect(rows).toEqual([{ autenticidad: "DUDOSA" }]);
    });

    it("la aplicación puede insertar la columna y solo esas: privilegios exactos de la tabla", async () => {
      const { rows } = await dueno.query(
        "select column_name from information_schema.column_privileges where grantee = 'pedernal_app' and table_name = 'respuesta_de_pedido' and privilege_type = 'INSERT' order by 1",
      );
      expect(rows.map((r: { column_name: string }) => r.column_name)).toEqual([
        "asunto",
        "autenticidad",
        "cuerpo",
        "empresa_id",
        "estado",
        "id",
        "mensaje_externo",
        "pedido_id",
        "recibida_en",
        "remitente",
      ]);
    });

    describe("reversión", () => {
      const REVERSION = "reversiones/0208_revertir_autenticidad_de_respuestas.sql";
      const MIGRACION = "0208_autenticidad_de_respuestas.sql";
      const columna = async (c: pg.Client): Promise<number> =>
        (
          await c.query(
            "select 1 from information_schema.columns where table_name = 'respuesta_de_pedido' and column_name = 'autenticidad'",
          )
        ).rowCount ?? 0;

      it("sin datos revierte, la migración se puede volver a aplicar y repetir la reversión avisa", async () => {
        const aparte = await crearBaseAparte(base as NonNullable<typeof base>);
        const c = new pg.Client({ connectionString: aparte.base.dueno });
        await c.connect();
        try {
          const reversion = await readFile(join(CARPETA_DE_MIGRACIONES, REVERSION), "utf8");
          const migracion = await readFile(join(CARPETA_DE_MIGRACIONES, MIGRACION), "utf8");
          expect(await columna(c)).toBe(1);
          await c.query(reversion);
          expect(await columna(c)).toBe(0);
          expect(
            (await c.query("select 1 from public.migracion where nombre = $1", [MIGRACION]))
              .rowCount,
          ).toBe(0);
          await c.query(reversion).then(
            () => expect.unreachable("revertir sin la columna tiene que avisar"),
            (error: unknown) => expect((error as { code?: string }).code).toBe("55000"),
          );
          await c.query(migracion);
          expect(await columna(c)).toBe(1);
        } finally {
          await c.end();
          await aparte.destruir();
        }
      });

      it("con una autenticidad registrada FRENA (55000) y la columna sigue", async () => {
        const id = await pedido();
        await conAppDe(b(), m, async (s) => {
          filas(await insertar(s, id, "DUDOSA"), 1);
          await s.confirmar();
        });
        const reversion = await readFile(join(CARPETA_DE_MIGRACIONES, REVERSION), "utf8");
        await dueno.query(reversion).then(
          () => expect.unreachable("con autenticidades registradas no se revierte"),
          (error: unknown) => expect((error as { code?: string }).code).toBe("55000"),
        );
        expect(await columna(dueno)).toBe(1);
      });
    });
  },
);
