import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type { VidrieraPublicada } from "../../src/puertos/vidriera-publica";
import { deLaMarca } from "../utilidades/alcance-del-host";
import { montarCatalogo, productoDeBase, valorDe } from "./catalogo-apoyo";
import {
  MARCA_DEL_HOST,
  adaptadorReal,
  montarEnsayo,
  precioDeBase,
  type Catalogo,
  type Ensayo,
} from "./carta-publica-lectura-apoyo";
import type { BaseDePruebas } from "./global";

/**
 * El orden a mano de los platos en la carta que ve el comensal (DEC-CAT-048), contra una base real y el rol `pedernal_publico` VERDADERO: una sección «Alfabético» sale igual que siempre; después de
 * `ordenarRenglonesDeSeccion` («A mano») sale en ese orden, con una familia agrupada en su lugar y sus productos juntos. Aislamiento: otra empresa no puede reordenar la sección ni ve el orden ajeno, y
 * su carta no cambia.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });

describe.skipIf(base === null)("la carta pública en el orden guardado a mano", () => {
  let c: Catalogo;
  let en: Ensayo;
  let otra: Ensayo;
  let vidriera: ReturnType<typeof adaptadorReal>["vidriera"];
  let publicas: ReturnType<typeof adaptadorReal>["publicas"];
  beforeAll(async () => {
    c = await montarCatalogo(base as BaseDePruebas);
    en = await montarEnsayo(c);
    otra = await montarEnsayo(c);
    ({ vidriera, publicas } = adaptadorReal(c));
  });
  afterAll(async () => {
    await publicas.cerrar();
    await c.cerrar();
  });

  const q = (sql: string, p: unknown[] = []) => c.dueno.query(sql, p);
  const carta = async (codigo: string) =>
    (await vidriera.porCodigo(deLaMarca(MARCA_DEL_HOST), codigo)) as VidrieraPublicada;
  const nombres = async (codigo: string, seccion: string) =>
    (await carta(codigo)).secciones
      .find((s) => s.nombre === seccion)
      // Cada plato lleva el nombre de su sección al final (los nombres son únicos por empresa): se compara sin él.
      ?.productos.map((p) => p.nombre.replace(` ${seccion}`, ""));

  /** Una sección con «Agua», «Jugo» y «Soda» (con precio), y una familia agrupada «Cafés» con «Cortado» y «Espresso». */
  async function bebidas(ensayo: Ensayo, nombre: string) {
    const e = ensayo.e;
    const seccion = randomUUID();
    await q(
      "insert into seccion_de_vidriera (id, empresa_id, nombre, nombre_clave, orden) values ($1, $2, $3, lower($3), 9)",
      [seccion, e.empresa, nombre],
    );
    const ids: Record<string, string> = {};
    for (const plato of ["Agua", "Jugo", "Soda", "Cortado", "Espresso"]) {
      const id = await productoDeBase(c.dueno, e.empresa, { nombre: `${plato} ${nombre}` });
      await q("update producto set seccion_de_vidriera_id = $2 where id = $1", [id, seccion]);
      await precioDeBase(c.dueno, {
        empresa: e.empresa,
        producto: id,
        precio: "2500",
        desde: "2026-10-01T00:00:00Z",
      });
      ids[plato] = id;
    }
    const familia = randomUUID();
    await q(
      "insert into familia_de_producto (id, empresa_id, nombre, nombre_clave, agrupar_en_vidriera, forma_en_la_vidriera) values ($1, $2, $3, lower($3), true, 'EN_FILA')",
      [familia, e.empresa, `Cafés ${nombre}`],
    );
    for (const [i, plato] of ["Espresso", "Cortado"].entries()) {
      await q(
        "insert into miembro_de_familia (empresa_id, familia_id, producto_id, posicion, agregado_en) values ($1, $2, $3, $4, now())",
        [e.empresa, familia, ids[plato], i + 1],
      );
    }
    const renglon = (plato: string) => ({ tipo: "PRODUCTO" as const, id: ids[plato] as string });
    return { seccion, familia, renglon };
  }

  it("una sección «Alfabético» sale igual que siempre (por nombre); «A mano» sale en el orden guardado, con la familia en su lugar y sus productos juntos", async () => {
    const b = await bebidas(en, "Bebidas");
    expect(await nombres(en.carta1.codigo, "Bebidas")).toEqual([
      "Agua",
      "Cortado",
      "Espresso",
      "Jugo",
      "Soda",
    ]);
    valorDe(
      await c.casos.ordenarRenglonesDeSeccion(en.e.gerente, {
        seccionId: b.seccion,
        versionDelOrdenEsperada: 1,
        modo: "A_MANO",
        renglones: [
          b.renglon("Soda"),
          { tipo: "FAMILIA", id: b.familia },
          b.renglon("Agua"),
          b.renglon("Jugo"),
        ],
      }),
    );
    // La familia ocupa su lugar con sus productos en el orden de la familia; la misma en la carta de la otra sucursal de la empresa (el orden es por empresa).
    for (const codigo of [en.carta1.codigo, en.carta2.codigo])
      expect(await nombres(codigo, "Bebidas"), codigo).toEqual([
        "Soda",
        "Espresso",
        "Cortado",
        "Agua",
        "Jugo",
      ]);
    // Volver a «Alfabético» la deja como siempre.
    valorDe(
      await c.casos.ordenarRenglonesDeSeccion(en.e.gerente, {
        seccionId: b.seccion,
        versionDelOrdenEsperada: 2,
        modo: "ALFABETICO",
      }),
    );
    expect(await nombres(en.carta1.codigo, "Bebidas")).toEqual([
      "Agua",
      "Cortado",
      "Espresso",
      "Jugo",
      "Soda",
    ]);
  });

  it("un plato oculto en la sucursal no sale y los demás conservan su orden", async () => {
    const b = await bebidas(en, "Jugos");
    valorDe(
      await c.casos.ordenarRenglonesDeSeccion(en.e.gerente, {
        seccionId: b.seccion,
        versionDelOrdenEsperada: 1,
        modo: "A_MANO",
        renglones: [
          b.renglon("Jugo"),
          b.renglon("Soda"),
          b.renglon("Agua"),
          { tipo: "FAMILIA", id: b.familia },
        ],
      }),
    );
    valorDe(
      await c.casos.ocultarProducto(en.e.gerente, {
        productoId: b.renglon("Soda").id,
        alcance: { tipo: "SUCURSAL", sucursalId: en.e.sucursal },
        oculto: true,
      }),
    );
    expect(await nombres(en.carta1.codigo, "Jugos")).toEqual([
      "Jugo",
      "Agua",
      "Espresso",
      "Cortado",
    ]);
  });

  it("aislamiento: otra empresa no puede reordenar la sección ajena, no ve su orden y su propia carta no cambia", async () => {
    const mia = await bebidas(en, "Tragos");
    const suya = await bebidas(otra, "Tragos");
    const ajeno = await c.casos.ordenarRenglonesDeSeccion(otra.e.gerente, {
      seccionId: mia.seccion,
      versionDelOrdenEsperada: 1,
      modo: "A_MANO",
      renglones: [mia.renglon("Soda"), mia.renglon("Jugo"), mia.renglon("Agua")],
    });
    expect(ajeno.ok).toBe(false);
    valorDe(
      await c.casos.ordenarRenglonesDeSeccion(en.e.gerente, {
        seccionId: mia.seccion,
        versionDelOrdenEsperada: 1,
        modo: "A_MANO",
        renglones: [
          mia.renglon("Soda"),
          mia.renglon("Jugo"),
          mia.renglon("Agua"),
          { tipo: "FAMILIA", id: mia.familia },
        ],
      }),
    );
    expect(await nombres(en.carta1.codigo, "Tragos")).toEqual([
      "Soda",
      "Jugo",
      "Agua",
      "Espresso",
      "Cortado",
    ]);
    // La otra empresa: su sección sigue «Alfabético» y por nombre, aunque tenga los mismos platos.
    expect(await nombres(otra.carta1.codigo, "Tragos")).toEqual([
      "Agua",
      "Cortado",
      "Espresso",
      "Jugo",
      "Soda",
    ]);
    expect(suya.seccion).not.toBe(mia.seccion);
    const filas = await q(
      "select count(*)::int as n from lugar_en_vidriera_de_producto where empresa_id = $1",
      [otra.e.empresa],
    );
    expect((filas.rows[0] as { n: number }).n).toBe(0);
  });
});
