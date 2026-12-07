import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import { describe, expect, inject, it } from "vitest";
import { leerEstadoDeMigraciones } from "../../src/adaptadores/postgres/estado-de-migraciones";
import {
  ErrorDeMigracion,
  aplicarMigraciones,
  mayorNumeroRegistrado,
  migracionesRetrasadas,
} from "../../src/adaptadores/postgres/migraciones";
import { crearBaseAparte } from "./entorno";
import { reaplicarMigraciones } from "./reaplicar-migraciones";

/**
 * H-BASE-08 (AUD-AISL-2, PR-B): el ejecutor rechaza una migración nueva con número MENOR que el último aplicado. Vale hacia adelante (compara contra lo registrado), no mira los huecos
 * de numeración, no aplica en una base nueva y comprueba ANTES de aplicar cualquier migración (no deja nada a medias).
 *
 * CONDICIÓN DEL DUEÑO: la regla se entrega activa pero solo se mergea cuando 0137, 0142 y 0149 a 0151 están aplicadas en preview, `cliente-hdn` y producción (el «Migrar camino B»);
 * hasta entonces había migraciones en vuelo con números salteados. El historial real (preview y producción con 0114 y luego 0151; hdn con huecos) se cubre en «historial real».
 */
const base = inject("baseDePruebas");

async function carpetaCon(archivos: Record<string, string>): Promise<string> {
  const carpeta = await mkdtemp(join(tmpdir(), "pedernal-retrasadas-"));
  for (const [nombre, contenido] of Object.entries(archivos)) {
    await writeFile(join(carpeta, nombre), contenido);
  }
  return carpeta;
}

/** Una migración mínima que deja una tabla con su nombre: se ve si se aplicó o no. */
const tabla = (nombre: string) => `CREATE TABLE ${nombre} (id int);`;

describe("migracionesRetrasadas (la regla pura)", () => {
  it("devuelve las sin registrar con número menor que el mayor registrado, ordenadas", () => {
    expect(
      migracionesRetrasadas(
        ["0001_a.sql", "0005_e.sql"],
        ["0004_d.sql", "0002_b.sql", "0006_f.sql", "0005_x.sql"],
      ),
    ).toEqual(["0002_b.sql", "0004_d.sql"]);
  });
  it("con nada registrado no hay retrasadas (base nueva)", () => {
    expect(migracionesRetrasadas([], ["0002_b.sql", "0001_a.sql"])).toEqual([]);
  });
  it("un número IGUAL al mayor no es retrasado (lo detecta el control de números repetidos) y uno mayor tampoco", () => {
    expect(migracionesRetrasadas(["0003_c.sql"], ["0003_otra.sql", "0004_d.sql"])).toEqual([]);
  });
  it("los huecos de numeración no cuentan: solo se compara contra lo registrado", () => {
    expect(migracionesRetrasadas(["0001_a.sql", "0114_z.sql"], ["0151_n.sql"])).toEqual([]);
  });
  it("el mayor registrado se compara por número, no por el orden en que llegan", () => {
    expect(mayorNumeroRegistrado(["0010_a.sql", "0002_b.sql", "0009_c.sql"])).toBe("0010");
    expect(mayorNumeroRegistrado([])).toBe("");
  });
});

describe.skipIf(base === null)("el ejecutor rechaza una migración retrasada", () => {
  const b = () => base as NonNullable<typeof base>;

  const tablasDe = async (url: string) => {
    const c = new pg.Client({ connectionString: url });
    await c.connect();
    try {
      const { rows } = await c.query<{ table_name: string }>(
        "select table_name from information_schema.tables where table_schema = 'public' and table_name <> 'migracion' order by 1",
      );
      const registro = await c.query<{ nombre: string }>(
        "select nombre from migracion order by nombre",
      );
      return {
        tablas: rows.map((r) => r.table_name),
        registro: registro.rows.map((r) => r.nombre),
      };
    } finally {
      await c.end();
    }
  };

  /** Una base aparte con estas migraciones ya aplicadas, y la lista de carpetas a borrar al terminar. */
  async function conBase(
    aplicadas: Record<string, string>,
    prueba: (
      aparte: Awaited<ReturnType<typeof crearBaseAparte>>,
      carpetaDe: typeof carpetaCon,
    ) => Promise<void>,
  ) {
    const aparte = await crearBaseAparte(b(), { migrar: false });
    const carpetas: string[] = [];
    const carpetaDe: typeof carpetaCon = async (archivos) => {
      const c = await carpetaCon(archivos);
      carpetas.push(c);
      return c;
    };
    try {
      await aplicarMigraciones(aparte.base.dueno, await carpetaDe(aplicadas));
      await prueba(aparte, carpetaDe);
    } finally {
      for (const c of carpetas) await rm(c, { recursive: true, force: true });
      await aparte.destruir();
    }
  }

  it("(a) un archivo nuevo MENOR que el máximo registrado: error con su nombre y el máximo, y no aplica nada", async () => {
    await conBase(
      { "0001_a.sql": tabla("t1"), "0003_c.sql": tabla("t3") },
      async (aparte, carpetaDe) => {
        const carpeta = await carpetaDe({
          "0001_a.sql": tabla("t1"),
          "0002_b.sql": tabla("t2"),
          "0003_c.sql": tabla("t3"),
        });
        const falla = await aplicarMigraciones(aparte.base.dueno, carpeta).catch((e: unknown) => e);
        expect(falla).toBeInstanceOf(ErrorDeMigracion);
        expect((falla as Error).message).toContain("0002_b.sql");
        expect((falla as Error).message).toContain("0003");
        expect((falla as Error).message).toMatch(/renumer/);
        expect(await tablasDe(aparte.base.dueno)).toEqual({
          tablas: ["t1", "t3"],
          registro: ["0001_a.sql", "0003_c.sql"],
        });
      },
    );
  });

  it("(b) un archivo nuevo MAYOR que el máximo registrado se aplica", async () => {
    await conBase(
      { "0001_a.sql": tabla("t1"), "0003_c.sql": tabla("t3") },
      async (aparte, carpetaDe) => {
        const carpeta = await carpetaDe({
          "0001_a.sql": tabla("t1"),
          "0003_c.sql": tabla("t3"),
          "0004_d.sql": tabla("t4"),
        });
        const r = await aplicarMigraciones(aparte.base.dueno, carpeta);
        expect(r).toEqual({ aplicadas: ["0004_d.sql"], yaAplicadas: ["0001_a.sql", "0003_c.sql"] });
      },
    );
  });

  it("(c) una base VACÍA aplica todo, aunque lleguen salteadas o desordenadas por nombre", async () => {
    const aparte = await crearBaseAparte(b(), { migrar: false });
    const carpeta = await carpetaCon({
      "0003_c.sql": tabla("t3"),
      "0001_a.sql": tabla("t1"),
      "0002_b.sql": tabla("t2"),
    });
    try {
      const r = await aplicarMigraciones(aparte.base.dueno, carpeta);
      expect(r.aplicadas).toEqual(["0001_a.sql", "0002_b.sql", "0003_c.sql"]);
    } finally {
      await rm(carpeta, { recursive: true, force: true });
      await aparte.destruir();
    }
  });

  it("(d) un HUECO de numeración no es problema (ni en una base nueva ni hacia adelante)", async () => {
    await conBase(
      { "0001_a.sql": tabla("t1"), "0005_e.sql": tabla("t5") },
      async (aparte, carpetaDe) => {
        const carpeta = await carpetaDe({
          "0001_a.sql": tabla("t1"),
          "0005_e.sql": tabla("t5"),
          "0009_i.sql": tabla("t9"),
        });
        expect((await aplicarMigraciones(aparte.base.dueno, carpeta)).aplicadas).toEqual([
          "0009_i.sql",
        ]);
      },
    );
  });

  it("(e) dos con el mismo número: el error de siempre, también con la base ya migrada", async () => {
    await conBase({ "0001_a.sql": tabla("t1") }, async (aparte, carpetaDe) => {
      const carpeta = await carpetaDe({
        "0001_a.sql": tabla("t1"),
        "0002_b.sql": tabla("t2"),
        "0002_c.sql": tabla("t2b"),
      });
      await expect(aplicarMigraciones(aparte.base.dueno, carpeta)).rejects.toThrow(/mismo número/);
    });
  });

  it("(f) se comprueba ANTES de aplicar cualquiera: una retrasada junto a una nueva válida no deja la nueva aplicada", async () => {
    await conBase(
      { "0001_a.sql": tabla("t1"), "0003_c.sql": tabla("t3") },
      async (aparte, carpetaDe) => {
        const carpeta = await carpetaDe({
          "0001_a.sql": tabla("t1"),
          "0002_b.sql": tabla("t2"),
          "0003_c.sql": tabla("t3"),
          "0004_d.sql": tabla("t4"),
        });
        await expect(aplicarMigraciones(aparte.base.dueno, carpeta)).rejects.toThrow(/0002_b\.sql/);
        expect(await tablasDe(aparte.base.dueno)).toEqual({
          tablas: ["t1", "t3"],
          registro: ["0001_a.sql", "0003_c.sql"],
        });
      },
    );
  });

  it("(g) historial real: registradas 0001, 0114 y 0151 (saltos y huecos) y un archivo 0152 nuevo: corre sin rechazar", async () => {
    const real = {
      "0001_a.sql": tabla("t1"),
      "0114_x.sql": tabla("t114"),
      "0151_z.sql": tabla("t151"),
    };
    await conBase(real, async (aparte, carpetaDe) => {
      const carpeta = await carpetaDe({ ...real, "0152_n.sql": tabla("t152") });
      expect((await aplicarMigraciones(aparte.base.dueno, carpeta)).aplicadas).toEqual([
        "0152_n.sql",
      ]);
      // Y repetir no cambia nada.
      expect((await aplicarMigraciones(aparte.base.dueno, carpeta)).aplicadas).toEqual([]);
    });
  });

  it("(h) el modo «ver» (solo lectura) avisa de la retrasada antes de aplicar, y no escribe nada", async () => {
    await conBase(
      { "0001_a.sql": tabla("t1"), "0003_c.sql": tabla("t3") },
      async (aparte, carpetaDe) => {
        const carpeta = await carpetaDe({
          "0001_a.sql": tabla("t1"),
          "0002_b.sql": tabla("t2"),
          "0003_c.sql": tabla("t3"),
          "0004_d.sql": tabla("t4"),
        });
        const estado = await leerEstadoDeMigraciones(aparte.base.dueno, carpeta);
        expect(estado.retrasadas).toEqual(["0002_b.sql"]);
        expect(estado.pendientes).toEqual(["0002_b.sql", "0004_d.sql"]);
        expect((await tablasDe(aparte.base.dueno)).tablas).toEqual(["t1", "t3"]);
      },
    );
  });
  it("(i) tras revertir una migración con otras posteriores registradas, el ejecutor NO la reaplica (no hay opción para saltear la cerradura): se reaplica a mano con el SQL revisado", async () => {
    const archivos = {
      "0001_a.sql": tabla("t1"),
      "0002_b.sql": tabla("t2"),
      "0003_c.sql": tabla("t3"),
    };
    await conBase(archivos, async (aparte, carpetaDe) => {
      const carpeta = await carpetaDe(archivos);
      // Lo que hace una reversión: deshace la migración y borra su fila del registro.
      const c = new pg.Client({ connectionString: aparte.base.dueno });
      await c.connect();
      try {
        await c.query("DROP TABLE t2");
        await c.query("DELETE FROM migracion WHERE nombre = '0002_b.sql'");
      } finally {
        await c.end();
      }
      await expect(aplicarMigraciones(aparte.base.dueno, carpeta)).rejects.toThrow(/0002_b\.sql/);
      // El camino real: SQL manual revisado (acá, el ayudante de pruebas que hace lo mismo que el operador).
      expect(await reaplicarMigraciones(aparte.base.dueno, carpeta)).toEqual(["0002_b.sql"]);
      expect((await tablasDe(aparte.base.dueno)).registro).toEqual([
        "0001_a.sql",
        "0002_b.sql",
        "0003_c.sql",
      ]);
    });
  });
});
