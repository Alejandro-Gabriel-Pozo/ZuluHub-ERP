import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { claveDeCompra, huellaAlAzar, proveedorDeBase } from "./compras-apoyo";
import { crearBaseAparte } from "./entorno";
import { crearMundo, type Mundo } from "./fiscal-apoyo";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";

/**
 * Migración 0144 (Compras CP-4b): el reintegro del proveedor en EFECTIVO. Relaja un CHECK (`medio_de_reintegro_medio_ck` admite `EFECTIVO`): no cambia ninguna fila (los reintegros ya hechos quedan igual), se puede repetir, y los
 * demás cierres de 0136 siguen (un medio por tipo, la suma exacta, un medio inexistente rechazado). La REVERSIÓN restaura el CHECK de 0136 y FRENA si hay una línea de efectivo guardada (sin tocar nada); sin ellas, vuelve a prohibirlo,
 * se puede repetir y deja libre su fila del registro. Con SQL directo del dueño: los disparadores y las restricciones valen aun para él.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const ARCHIVO = "0144_reintegro_de_proveedor_en_efectivo.sql";
const leer = (...partes: string[]) => readFile(join(CARPETA_DE_MIGRACIONES, ...partes), "utf8");
const MIGRACION = () => leer(ARCHIVO);
const REVERSION = () => leer("reversiones", "0144_revertir_reintegro_de_proveedor_en_efectivo.sql");

describe.skipIf(base === null)("0144: reintegro del proveedor en efectivo", () => {
  let aparte: Awaited<ReturnType<typeof crearBaseAparte>>;
  let dueno: pg.Client;
  let m: Mundo;
  let proveedor: string;

  beforeAll(async () => {
    if (base === null) return;
    aparte = await crearBaseAparte(base);
    dueno = new pg.Client({ connectionString: aparte.base.dueno });
    await dueno.connect();
    m = await crearMundo(dueno);
    proveedor = await proveedorDeBase(dueno, m);
  });
  afterAll(async () => {
    await dueno.end();
    await aparte.destruir();
  });

  type Medio = Readonly<{ medio: string; importe: string }>;
  /** Un reintegro con sus medios en UNA transacción (el importe es la suma de los medios); lanza lo que rechace la base. */
  const reintegro = async (medios: readonly Medio[]): Promise<string> => {
    const id = randomUUID();
    const importe = medios.reduce((a, x) => a + Number(x.importe), 0).toFixed(2);
    await dueno.query("begin");
    try {
      await dueno.query(
        `insert into reintegro_de_proveedor (id, empresa_id, proveedor_id, fecha_de_cobro, importe, motivo, clave_idempotencia, huella, registrado_por)
         values ($1, $2, $3, '2026-10-10', $4, 'El proveedor devolvió el anticipo', $5, $6, $7)`,
        [id, m.empresa, proveedor, importe, claveDeCompra(), huellaAlAzar(), m.persona],
      );
      let n = 1;
      for (const x of medios) {
        await dueno.query(
          "insert into medio_de_reintegro (empresa_id, reintegro_id, numero, medio, importe) values ($1, $2, $3, $4, $5)",
          [m.empresa, id, n++, x.medio, x.importe],
        );
      }
      await dueno.query("commit");
    } catch (error) {
      await dueno.query("rollback");
      throw error;
    }
    return id;
  };
  const correr = async (sql: string) => {
    await dueno.query("begin");
    try {
      await dueno.query(sql);
      await dueno.query("commit");
    } catch (error) {
      await dueno.query("rollback");
      throw error;
    }
  };
  const medioCk = async () =>
    (
      await dueno.query<{ def: string }>(
        `select pg_get_constraintdef(oid) as def from pg_constraint where conrelid = 'medio_de_reintegro'::regclass and conname = 'medio_de_reintegro_medio_ck'`,
      )
    ).rows[0]?.def ?? "";
  const todosLosMedios = async () =>
    (
      await dueno.query<{ reintegro_id: string; numero: number; medio: string; importe: string }>(
        "select reintegro_id, numero, medio, importe::text as importe from medio_de_reintegro order by reintegro_id, numero",
      )
    ).rows;
  const registro = async () =>
    (await dueno.query("select 1 from migracion where nombre = $1", [ARCHIVO])).rowCount;

  it("relaja el CHECK sin cambiar ninguna fila (los reintegros ya hechos quedan igual), repetirla no cambia nada, y los demás cierres siguen", async () => {
    // Se vuelve al CHECK de 0136 (sin efectivo) con reintegros ya cargados, como una base real antes de CP-4b.
    await correr(await REVERSION());
    expect(await medioCk()).not.toContain("EFECTIVO");
    await expect(reintegro([{ medio: "EFECTIVO", importe: "100.00" }])).rejects.toThrow(
      /medio_de_reintegro_medio_ck/,
    );
    const hecho = await reintegro([
      { medio: "QR", importe: "40.00" },
      { medio: "TRANSFERENCIA", importe: "60.00" },
    ]);
    const antes = await todosLosMedios();
    expect(antes).toHaveLength(2);

    await correr(await MIGRACION());
    expect(await medioCk()).toContain("EFECTIVO");
    expect(await todosLosMedios()).toEqual(antes);
    // Repetirla no cambia nada.
    await correr(await MIGRACION());
    expect(await todosLosMedios()).toEqual(antes);
    expect(antes.every((x) => x.reintegro_id === hecho)).toBe(true);

    // El efectivo entra, solo o mezclado.
    await reintegro([{ medio: "EFECTIVO", importe: "100.00" }]);
    await reintegro([
      { medio: "EFECTIVO", importe: "40.00" },
      { medio: "TRANSFERENCIA", importe: "60.00" },
    ]);
    // Los demás cierres de 0136 siguen: un medio por tipo, la suma exacta y un medio que no está en la lista.
    await expect(
      reintegro([
        { medio: "EFECTIVO", importe: "50.00" },
        { medio: "EFECTIVO", importe: "50.00" },
      ]),
    ).rejects.toThrow(/uno_por_medio_uk/);
    await dueno.query("begin");
    await expect(
      dueno.query(
        `insert into reintegro_de_proveedor (id, empresa_id, proveedor_id, fecha_de_cobro, importe, motivo, clave_idempotencia, huella, registrado_por)
         values ($1, $2, $3, '2026-10-10', 100.00, 'x', $4, $5, $6)`,
        [randomUUID(), m.empresa, proveedor, claveDeCompra(), huellaAlAzar(), m.persona],
      ),
    ).resolves.toBeDefined();
    await dueno.query("rollback");
    await expect(reintegro([{ medio: "CHEQUE", importe: "100.00" }])).rejects.toThrow(
      /medio_de_reintegro_medio_ck/,
    );
  });

  it("la reversión FRENA con una línea de efectivo guardada (sin tocar el CHECK ni borrar nada); sin ellas vuelve a prohibirlo, se puede repetir y deja libre su fila del registro", async () => {
    const reversion = await REVERSION();
    // Con efectivo guardado (de la prueba anterior) frena con el aviso al dueño y todo queda como estaba.
    expect((await todosLosMedios()).some((x) => x.medio === "EFECTIVO")).toBe(true);
    const antes = await todosLosMedios();
    const registroAntes = await registro();
    await expect(correr(reversion)).rejects.toThrow(
      /líneas de reintegros de proveedores en efectivo/,
    );
    expect(await medioCk()).toContain("EFECTIVO");
    expect(await todosLosMedios()).toEqual(antes);
    expect(await registro()).toBe(registroAntes);

    // Sin filas de efectivo (son de solo inserción, no se pueden borrar): una base aparte con los medios que no son efectivo.
    const otra = await crearBaseAparte(base as NonNullable<typeof base>);
    const limpio = new pg.Client({ connectionString: otra.base.dueno });
    await limpio.connect();
    try {
      const mundo = await crearMundo(limpio);
      const prov = await proveedorDeBase(limpio, mundo);
      const id = randomUUID();
      await limpio.query("begin");
      await limpio.query(
        `insert into reintegro_de_proveedor (id, empresa_id, proveedor_id, fecha_de_cobro, importe, motivo, clave_idempotencia, huella, registrado_por)
         values ($1, $2, $3, '2026-10-10', 100.00, 'Anticipo', $4, $5, $6)`,
        [id, mundo.empresa, prov, claveDeCompra(), huellaAlAzar(), mundo.persona],
      );
      await limpio.query(
        "insert into medio_de_reintegro (empresa_id, reintegro_id, numero, medio, importe) values ($1, $2, 1, 'QR', 100.00)",
        [mundo.empresa, id],
      );
      await limpio.query("commit");
      const ck = async () =>
        (
          await limpio.query<{ def: string }>(
            `select pg_get_constraintdef(oid) as def from pg_constraint where conrelid = 'medio_de_reintegro'::regclass and conname = 'medio_de_reintegro_medio_ck'`,
          )
        ).rows[0]?.def ?? "";
      const correrEn = async (sql: string) => {
        await limpio.query("begin");
        try {
          await limpio.query(sql);
          await limpio.query("commit");
        } catch (error) {
          await limpio.query("rollback");
          throw error;
        }
      };
      await correrEn(reversion);
      expect(await ck()).not.toContain("EFECTIVO");
      expect(
        (await limpio.query("select 1 from migracion where nombre = $1", [ARCHIVO])).rowCount,
      ).toBe(0);
      // Se puede repetir sin que cambie nada, y la migración se vuelve a aplicar.
      await correrEn(reversion);
      expect(await ck()).not.toContain("EFECTIVO");
      await correrEn(await MIGRACION());
      expect(await ck()).toContain("EFECTIVO");
      // El reintegro de antes sigue ahí, con su medio.
      expect(
        (await limpio.query("select medio from medio_de_reintegro where reintegro_id = $1", [id]))
          .rows,
      ).toEqual([{ medio: "QR" }]);
    } finally {
      await limpio.end();
      await otra.destruir();
    }
  });

  it("sin el CHECK o sin 0136 la migración se frena antes de tocar nada", async () => {
    await dueno.query("begin");
    await dueno.query("alter table medio_de_reintegro drop constraint medio_de_reintegro_medio_ck");
    await expect(dueno.query(await MIGRACION())).rejects.toThrow(/falta el CHECK/);
    await dueno.query("rollback");
    expect(await medioCk()).toContain("EFECTIVO");
  });
});
