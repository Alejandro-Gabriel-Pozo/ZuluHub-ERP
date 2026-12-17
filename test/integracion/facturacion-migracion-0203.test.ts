import { readFile, readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { describe, expect, inject, it, vi } from "vitest";
import { aplicarMigraciones } from "../../src/adaptadores/postgres/migraciones";
import { FORMA_DEL_CODIGO_DE_RENGLON } from "../../src/modulos/fiscal/publico";
import {
  RENGLON_DE_121,
  crearComprobante,
  crearEscenario,
  type Escenario,
} from "./facturacion-apoyo";
import type { BaseDePruebas } from "./global";
import { sembrarMarcaPrincipalDePrueba } from "./marcas-de-prueba";
import {
  CARPETA_DE_MIGRACIONES,
  baseConMigraciones,
  carpetaCon,
  huellaDeCatalogo,
} from "./marcas-apoyo";

/**
 * La migración 0203 (el código del producto congelado en el renglón del comprobante) sobre una base CON DATOS: aditiva, lo anterior queda en NULL, la lista de permitidos del
 * código es la de `producto.codigo` (0025) y la del dominio, el renglón sigue siendo de solo inserción y su reversión falla cerrado, sin borrar, si ya hay códigos.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const ARCHIVO = "0203_codigo_en_el_renglon_de_la_factura.sql";
const REVERSION = join(
  CARPETA_DE_MIGRACIONES,
  "reversiones",
  "0203_revertir_codigo_en_el_renglon_de_la_factura.sql",
);

/** Todo lo que hay en la carpeta ANTES de esta migración, en orden. */
async function anteriores(): Promise<string[]> {
  return (await readdir(CARPETA_DE_MIGRACIONES))
    .filter((n) => /^\d{4}_[a-z0-9_]+\.sql$/.test(n) && n < ARCHIVO)
    .sort();
}

describe.skipIf(base === null)(
  "migración 0203: el código del producto en el renglón de la factura",
  () => {
    const b = () => base as BaseDePruebas;

    async function conPrevias<T>(
      trabajo: (
        previa: Awaited<ReturnType<typeof baseConMigraciones>>,
        completa: string,
      ) => Promise<T>,
    ): Promise<T> {
      const previas = await anteriores();
      const previa = await baseConMigraciones(b(), previas);
      await sembrarMarcaPrincipalDePrueba(previa.aparte.base.dueno);
      const completa = await carpetaCon([...previas, ARCHIVO]);
      try {
        return await trabajo(previa, completa);
      } finally {
        await rm(completa, { recursive: true, force: true });
        await previa.cerrar();
      }
    }

    const huellaDeFacturacion = async (c: pg.Client): Promise<Record<string, string>> => {
      const r: Record<string, string> = {};
      for (const tabla of ["comprobante", "comprobante_linea", "comprobante_alicuota"]) {
        // La columna nueva todavía no existe en una base anterior: se compara sin ella.
        const { rows } = await c.query<{ h: string }>(
          `select coalesce(md5(string_agg((to_jsonb(t) - 'codigo')::text, '|' order by (to_jsonb(t) - 'codigo')::text)), '-') as h from ${tabla} t`,
        );
        r[tabla] = rows[0]?.h as string;
      }
      return r;
    };

    async function revertir(c: pg.Client): Promise<void> {
      const sql = await readFile(REVERSION, "utf8");
      await c.query("begin");
      try {
        await c.query(sql);
        await c.query("commit");
      } catch (error) {
        await c.query("rollback");
        throw error;
      }
    }

    /** Un comprobante con un renglón (con el código dado) creado por el dueño de la base. */
    const crearConCodigo = (c: pg.Client, e: Escenario, codigo: string | null) =>
      crearComprobante(c, e, {}, [{ ...RENGLON_DE_121, codigo }]);

    it("sobre una base con comprobantes reales no cambia NI UNA fila: el código queda en NULL y repetir no hace nada", async () => {
      await conPrevias(async (previa, completa) => {
        const e = await crearEscenario(previa.cliente);
        await crearComprobante(previa.cliente, e);
        await crearComprobante(previa.cliente, e, {
          origen_tipo: "EJEMPLAR_DE_TICKET",
          origen_id: "ticket-previo",
        });
        const antes = await huellaDeFacturacion(previa.cliente);

        const r = await aplicarMigraciones(previa.aparte.base.dueno, completa);
        expect(r.aplicadas).toEqual([ARCHIVO]);

        expect(await huellaDeFacturacion(previa.cliente)).toEqual(antes);
        expect(
          (
            await previa.cliente.query(
              "select count(*)::int as n, count(codigo)::int as con from comprobante_linea",
            )
          ).rows,
        ).toEqual([{ n: 2, con: 0 }]);
        const otra = await aplicarMigraciones(previa.aparte.base.dueno, completa);
        expect(otra.aplicadas).toEqual([]);
      });
    });

    it("si la columna ya existe (alguien la creó a mano) se frena y no cambia nada", async () => {
      await conPrevias(async (previa, completa) => {
        await previa.cliente.query("alter table comprobante_linea add column codigo text");
        const antes = await huellaDeCatalogo(previa.cliente);
        await expect(aplicarMigraciones(previa.aparte.base.dueno, completa)).rejects.toThrow(
          /ya existe/,
        );
        expect(await huellaDeCatalogo(previa.cliente)).toEqual(antes);
      });
    });

    it("el texto es aditivo: ninguna sentencia borra ni reescribe filas, y no hay CASCADE", async () => {
      const sql = await readFile(join(CARPETA_DE_MIGRACIONES, ARCHIVO), "utf8");
      const sinComentarios = (texto: string) =>
        texto
          .split("\n")
          .filter((l) => !l.trimStart().startsWith("--"))
          .join("\n");
      expect(sinComentarios(sql)).not.toMatch(/\b(DELETE|UPDATE|TRUNCATE|DROP|CASCADE)\b/i);
      expect(sinComentarios(await readFile(REVERSION, "utf8"))).not.toMatch(/\bCASCADE\b/i);
    });

    describe("lo que la base admite después de migrar", () => {
      const sondear = async <T>(
        trabajo: (c: pg.Client, e: Escenario) => Promise<T>,
      ): Promise<T> => {
        const aparte = await baseConMigraciones(b(), [...(await anteriores()), ARCHIVO]);
        try {
          await sembrarMarcaPrincipalDePrueba(aparte.aparte.base.dueno);
          const e = await crearEscenario(aparte.cliente);
          return await trabajo(aparte.cliente, e);
        } finally {
          await aparte.cerrar();
        }
      };

      it("el código admite NULL y de 1 a 40 letras, dígitos, punto, guion y guion bajo, y rechaza vacío, 41 caracteres, espacios y signos", async () => {
        await sondear(async (c, e) => {
          for (const valida of [null, "P-001", "a.b_c", "7", "A".repeat(40)]) {
            await crearConCodigo(c, e, valida);
          }
          for (const invalida of ["", "A".repeat(41), "p 1", "p1 ", "p/1", "p1\n", "ñ", "%"]) {
            await expect(crearConCodigo(c, e, invalida), JSON.stringify(invalida)).rejects.toThrow(
              /comprobante_linea_codigo_ck/,
            );
          }
        });
      });

      it("es la MISMA lista de permitidos que el código del producto (0025) y que la del dominio", async () => {
        await sondear(async (c) => {
          const forma = async (restriccion: string) => {
            const { rows } = await c.query<{ def: string }>(
              "select pg_get_constraintdef(oid) as def from pg_constraint where conname = $1",
              [restriccion],
            );
            return /~ '([^']+)'/.exec(rows[0]?.def ?? "")?.[1];
          };
          expect(await forma("comprobante_linea_codigo_ck")).toBe(
            FORMA_DEL_CODIGO_DE_RENGLON.source,
          );
          expect(await forma("producto_codigo_ck")).toBe(FORMA_DEL_CODIGO_DE_RENGLON.source);
        });
      });

      it("la aplicación puede escribir el código al insertar el renglón y nunca modificarlo ni borrarlo", async () => {
        await sondear(async (c) => {
          const privilegio = async (privilegio: string) =>
            (
              await c.query<{ p: boolean }>(
                "select has_column_privilege('pedernal_app', 'comprobante_linea', 'codigo', $1) as p",
                [privilegio],
              )
            ).rows[0]?.p;
          expect(await privilegio("INSERT")).toBe(true);
          expect(await privilegio("UPDATE")).toBe(false);
          expect(
            (
              await c.query<{ p: boolean }>(
                "select has_table_privilege('pedernal_app', 'comprobante_linea', 'DELETE') as p",
              )
            ).rows[0]?.p,
          ).toBe(false);
        });
      });

      it("el renglón con código es de solo inserción: ni el dueño de la base lo cambia (queda congelado)", async () => {
        await sondear(async (c, e) => {
          const id = await crearConCodigo(c, e, "P-001");
          await expect(
            c.query("update comprobante_linea set codigo = 'P-002' where comprobante_id = $1", [
              id,
            ]),
          ).rejects.toThrow();
          expect(
            (await c.query("select codigo from comprobante_linea where comprobante_id = $1", [id]))
              .rows,
          ).toEqual([{ codigo: "P-001" }]);
        });
      });
    });

    describe("reversión", () => {
      it("sin datos que la usen deja la facturación como antes, y la migración se puede aplicar de nuevo con el mismo resultado", async () => {
        await conPrevias(async (previa, completa) => {
          const e = await crearEscenario(previa.cliente);
          await crearComprobante(previa.cliente, e, {
            origen_tipo: "EJEMPLAR_DE_TICKET",
            origen_id: "t-1",
          });
          const antes = await huellaDeCatalogo(previa.cliente);
          await aplicarMigraciones(previa.aparte.base.dueno, completa);
          expect(await huellaDeCatalogo(previa.cliente)).not.toEqual(antes);

          await revertir(previa.cliente);
          expect(await huellaDeCatalogo(previa.cliente)).toEqual(antes);
          expect(
            (await previa.cliente.query("select count(*)::int as n from comprobante")).rows,
          ).toEqual([{ n: 1 }]);
          // Se puede repetir sin que cambie nada.
          await revertir(previa.cliente);
          expect(await huellaDeCatalogo(previa.cliente)).toEqual(antes);

          const otra = await aplicarMigraciones(previa.aparte.base.dueno, completa);
          expect(otra.aplicadas).toEqual([ARCHIVO]);
        });
      });

      it("con un renglón con código se NIEGA sin borrar nada (son registros fiscales)", async () => {
        await conPrevias(async (previa, completa) => {
          await aplicarMigraciones(previa.aparte.base.dueno, completa);
          const e = await crearEscenario(previa.cliente);
          await crearConCodigo(previa.cliente, e, "P-001");
          const antes = await huellaDeCatalogo(previa.cliente);
          await expect(revertir(previa.cliente)).rejects.toThrow(
            /1 renglones de comprobante con código/,
          );
          expect(await huellaDeCatalogo(previa.cliente)).toEqual(antes);
          expect(
            (await previa.cliente.query("select count(codigo)::int as n from comprobante_linea"))
              .rows,
          ).toEqual([{ n: 1 }]);
        });
      });

      it("necesita un rol que evada RLS: si no, rechaza (así no cuenta cero filas en silencio)", async () => {
        await conPrevias(async (previa, completa) => {
          await aplicarMigraciones(previa.aparte.base.dueno, completa);
          const c = new pg.Client({ connectionString: previa.aparte.base.plataforma });
          await c.connect();
          try {
            await expect(c.query(await readFile(REVERSION, "utf8"))).rejects.toThrow(/evada RLS/);
          } finally {
            await c.end();
          }
        });
      });
    });
  },
);
