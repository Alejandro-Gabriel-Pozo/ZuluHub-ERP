import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { sql } from "kysely";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { empresaId } from "../../src/primitivas/identificadores/marca";
import { comoEmpresa, crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";
import { reaplicarMigraciones } from "./reaplicar-migraciones";
import { crearEscenario } from "./facturacion-apoyo";

/**
 * 0426: un producto SERVICIO es siempre vendible, no lleva stock ni integra un combo. Todo se prueba con el rol de la aplicación, que es quien va a escribir. Previene: un corte de pelo con existencias,
 * o dentro de un combo, y una reversión que deje datos que la regla anterior no admite.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 120_000 });

describe.skipIf(base === null)("migración 0426: producto de tipo servicio", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let app: ReturnType<typeof crearEntornoDePrueba>;
  let dueno: pg.Client;
  let empresa: string;

  beforeAll(async () => {
    propia = await crearBaseAparte(base as NonNullable<typeof base>);
    app = crearEntornoDePrueba(propia.base, 4);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    empresa = (await crearEscenario(dueno)).empresa;
  });
  afterAll(async () => {
    await dueno.end();
    await app.cerrar();
    await propia.destruir();
  });

  /** Corre el SQL como `pedernal_app`, con el contexto de la empresa. Devuelve la restricción que lo frenó, o las filas escritas. */
  async function comoApp(consulta: ReturnType<typeof sql>): Promise<number | string> {
    let filas = 0;
    const r = await app.ejecutar({ contexto: comoEmpresa(empresaId(empresa)) }, async (tx) => {
      filas = Number((await consulta.execute(tx.db)).numAffectedRows ?? 0n);
      return { ok: true as const, valor: null };
    });
    if (r.ok) return filas;
    const error = r.error as Readonly<{ tipo: string; restriccion?: string }>;
    return error.restriccion ?? error.tipo;
  }
  const alta = (id: string, tipo: string, clase: string, nombre: string = randomUUID()) =>
    comoApp(
      sql`insert into producto (id, empresa_id, nombre, nombre_clave, tipo, clase_de_uso, unidad_base_id, dimension, unidad_de_venta_id)
          values (${id}, ${empresa}, ${nombre}, ${nombre}, ${tipo}, ${clase}, 'UNIDAD', 'CONTEO', 'UNIDAD') on conflict (id) do nothing`,
    );
  const articulo = (producto: string) =>
    comoApp(
      sql`insert into articulo_de_stock (id, empresa_id, producto_id, unidad_de_stock_id, dimension)
          values (${randomUUID()}, ${empresa}, ${producto}, 'UNIDAD', 'CONTEO')`,
    );
  const componente = (producto: string) =>
    comoApp(
      sql`insert into componente_de_conjunto (empresa_id, version_id, posicion, tipo, producto_id, cantidad, candidatos)
          values (${empresa}, ${randomUUID()}, 1, 'FIJO', ${producto}, 1, 0)`,
    );
  const candidato = (producto: string) =>
    comoApp(
      sql`insert into candidato_de_componente (empresa_id, version_id, posicion, producto_id, orden, opciones_predefinidas)
          values (${empresa}, ${randomUUID()}, 1, ${producto}, 1, 0)`,
    );

  it("un servicio entra solo como vendible; no admite stock ni entra en un combo, y un bien sigue como antes", async () => {
    const servicio = randomUUID();
    const bien = randomUUID();
    expect(await alta(servicio, "SERVICIO", "VENDIBLE")).toBe(1);
    expect(await alta(bien, "BIEN", "VENDIBLE")).toBe(1);
    for (const clase of ["MATERIA_PRIMA", "INSUMO", "REVENTA", "ELABORADO", "CONJUNTO"]) {
      expect(await alta(randomUUID(), "SERVICIO", clase), clase).toBe("producto_servicio_clase_ck");
    }
    expect(await alta(randomUUID(), "OTRO", "VENDIBLE")).toBe("producto_tipo_ck");

    expect(await articulo(servicio)).toBe("articulo_de_stock_sin_servicio_ck");
    expect(await componente(servicio)).toBe("componente_de_conjunto_sin_servicio_ck");
    expect(await candidato(servicio)).toBe("candidato_de_componente_sin_servicio_ck");
    // Con un bien los tres disparadores dejan pasar: el artículo entra y los del combo llegan a la clave foránea de la versión (inventada acá).
    expect(await articulo(bien)).toBe(1);
    expect(await componente(bien)).not.toContain("servicio");
    expect(await candidato(bien)).not.toContain("servicio");
  });

  it("dos altas a la vez del mismo servicio dejan uno", async () => {
    const id = randomUUID();
    const nombre = randomUUID();
    const dos = await Promise.all([
      alta(id, "SERVICIO", "VENDIBLE", nombre),
      alta(id, "SERVICIO", "VENDIBLE", nombre),
    ]);
    expect([...dos].sort()).toEqual([0, 1]);
    const { rows } = await dueno.query("select count(*)::int as n from producto where id = $1", [
      id,
    ]);
    expect(rows).toEqual([{ n: 1 }]);
  });

  it("reaplicarla frena; revertirla frena con un servicio y sin ninguno vuelve a «solo bienes»", async () => {
    const leer = (ruta: string) => readFile(join(CARPETA_DE_MIGRACIONES, ruta), "utf8");
    const migracion = await leer("0426_producto_de_tipo_servicio.sql");
    const reversion = await leer("reversiones/0426_revertir_producto_de_tipo_servicio.sql");
    await expect(dueno.query(migracion)).rejects.toMatchObject({ code: "55000" });
    await expect(dueno.query(reversion)).rejects.toThrow(/hay productos de tipo SERVICIO/);

    await dueno.query("begin");
    await dueno.query("set local session_replication_role = replica");
    await dueno.query("delete from producto where tipo = 'SERVICIO'");
    await dueno.query("commit");
    await dueno.query(reversion);
    expect(await alta(randomUUID(), "SERVICIO", "VENDIBLE")).toBe("producto_tipo_ck");
    await expect(dueno.query(reversion)).rejects.toThrow(/0426 no está aplicada/);
    expect(await reaplicarMigraciones(propia.base.dueno, CARPETA_DE_MIGRACIONES)).toEqual([
      "0426_producto_de_tipo_servicio.sql",
    ]);
    expect(await alta(randomUUID(), "SERVICIO", "VENDIBLE")).toBe(1);
  });
});
