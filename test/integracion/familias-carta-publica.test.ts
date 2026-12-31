import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type { VidrieraPublicada } from "../../src/puertos/vidriera-publica";
import { deLaMarca } from "../utilidades/alcance-del-host";
import { montarCatalogo, productoDeBase } from "./catalogo-apoyo";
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
 * FAM-2a contra una base real y el rol `pedernal_publico` VERDADERO: la carta publica las familias que se dibujan agrupadas con la MISMA regla del orden (activa, agrupa en la carta, dos o más
 * miembros en la misma sección), solo con los miembros publicados (no ocultos en la sucursal de la carta, activos y con precio) y con su nombre dentro de la familia. Aislamiento por empresa y por
 * sucursal, miembros quitados que no salen, y que el rol público lee `nombre_en_familia` y NO su clave de comparación.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });

describe.skipIf(base === null)("la carta pública con familias (FAM-2a, 0160)", () => {
  let c: Catalogo;
  let en: Ensayo;
  let vidriera: ReturnType<typeof adaptadorReal>["vidriera"];
  let publicas: ReturnType<typeof adaptadorReal>["publicas"];
  beforeAll(async () => {
    c = await montarCatalogo(base as BaseDePruebas);
    en = await montarEnsayo(c);
    ({ vidriera, publicas } = adaptadorReal(c));
  });
  afterAll(async () => {
    await publicas.cerrar();
    await c.cerrar();
  });

  const q = (sql: string, p: unknown[] = []) => c.dueno.query(sql, p);
  const carta = async (codigo: string) =>
    (await vidriera.porCodigo(deLaMarca(MARCA_DEL_HOST), codigo)) as VidrieraPublicada;

  /** Una sección «Bebidas» con tres gaseosas con precio y una familia que las agrupa, en la empresa del ensayo. */
  async function gaseosas(ensayo: Ensayo) {
    const e = ensayo.e;
    const seccion = randomUUID();
    await q(
      "insert into seccion_de_vidriera (id, empresa_id, nombre, nombre_clave, orden) values ($1, $2, 'Bebidas', 'bebidas', 9)",
      [seccion, e.empresa],
    );
    const ids: string[] = [];
    for (const [nombre, precio] of [
      ["Coca-Cola Zero 500 cc", "2500"],
      ["Coca-Cola 500 cc", "2500"],
      ["Sprite Lima 500 cc", "2400"],
    ] as const) {
      const id = await productoDeBase(c.dueno, e.empresa, { nombre });
      await q("update producto set seccion_de_vidriera_id = $2 where id = $1", [id, seccion]);
      await precioDeBase(c.dueno, {
        empresa: e.empresa,
        producto: id,
        precio,
        desde: "2026-10-01T00:00:00Z",
      });
      ids.push(id);
    }
    const familia = randomUUID();
    await q(
      "insert into familia_de_producto (id, empresa_id, nombre, nombre_clave, agrupar_en_vidriera, forma_en_la_vidriera) values ($1, $2, 'Gaseosas 500 cc', 'gaseosas 500 cc', true, 'EN_FILA')",
      [familia, e.empresa],
    );
    for (const [i, nombre] of ["Zero", null, "Lima"].entries()) {
      await q(
        "insert into miembro_de_familia (empresa_id, familia_id, producto_id, posicion, agregado_en, nombre_en_familia, nombre_en_familia_clave) values ($1, $2, $3, $4, now(), $5::text, lower($5::text))",
        [e.empresa, familia, ids[i], i + 1, nombre],
      );
    }
    return { seccion, ids: ids as [string, string, string], familia };
  }
  const bebidas = (v: VidrieraPublicada) => v.secciones.find((s) => s.nombre === "Bebidas");

  it("la familia sale en su sección con su nombre, el nombre dentro de la familia de cada miembro y SOLO esos datos; los productos siguen sueltos con su nombre completo", async () => {
    const g = await gaseosas(en);
    const b = bebidas(await carta(en.carta1.codigo));
    expect(b?.familias).toEqual([
      {
        id: g.familia,
        nombre: "Gaseosas 500 cc",
        productos: [
          { productoId: g.ids[0], nombreEnLaFamilia: "Zero" },
          { productoId: g.ids[1], nombreEnLaFamilia: null },
          { productoId: g.ids[2], nombreEnLaFamilia: "Lima" },
        ],
        // La forma elegida en la familia (0163) llega ya decidida; los precios son distintos y «En fila» agrupa igual.
        forma: { tipo: "EN_FILA" },
      },
    ]);
    // Sin forma elegida (NULL) rige la regla automática: con un precio distinto la familia sale suelta; con todos iguales, en una línea.
    await q("update familia_de_producto set forma_en_la_vidriera = null where id = $1", [
      g.familia,
    ]);
    expect(bebidas(await carta(en.carta1.codigo))?.familias).toBeUndefined();
    await precioDeBase(c.dueno, {
      empresa: en.e.empresa,
      producto: g.ids[2],
      precio: "2500",
      desde: "2026-10-02T00:00:00Z",
    });
    expect(bebidas(await carta(en.carta1.codigo))?.familias?.[0]?.forma).toEqual({
      tipo: "LINEA",
      aparte: [],
    });
    expect(b?.productos.map((p) => p.nombre).sort()).toEqual([
      "Coca-Cola 500 cc",
      "Coca-Cola Zero 500 cc",
      "Sprite Lima 500 cc",
    ]);
    expect(Object.keys(b?.familias?.[0]?.productos[0] ?? {}).sort()).toEqual([
      "nombreEnLaFamilia",
      "productoId",
    ]);
  });

  it("«Mayor precio primero» (0169): encendido, los miembros salen de mayor a menor precio con la regla única; apagado, en el orden de alta; otra empresa no se entera", async () => {
    const mia = await montarEnsayo(c);
    const g = await gaseosas(mia);
    // El tercero pasa a ser el más caro: de 2400 a 2600 (precio nuevo vigente desde después del de alta).
    await precioDeBase(c.dueno, {
      empresa: mia.e.empresa,
      producto: g.ids[2],
      precio: "2600",
      desde: "2026-10-02T00:00:00Z",
    });
    const orden = async () =>
      bebidas(await carta(mia.carta1.codigo))?.familias?.[0]?.productos.map((p) => p.productoId);
    expect(await orden()).toEqual([g.ids[0], g.ids[1], g.ids[2]]);
    await q("update familia_de_producto set mayor_precio_primero = true where id = $1", [
      g.familia,
    ]);
    // 2600 primero; los dos de 2500 empatan y quedan en el orden de alta de la familia.
    expect(await orden()).toEqual([g.ids[2], g.ids[0], g.ids[1]]);
    await q("update familia_de_producto set mayor_precio_primero = false where id = $1", [
      g.familia,
    ]);
    expect(await orden()).toEqual([g.ids[0], g.ids[1], g.ids[2]]);
    // Una familia de otra empresa, aunque la tenga encendida, no cambia nada de la mía.
    const ajena = await montarEnsayo(c);
    const deAjena = await gaseosas(ajena);
    await q("update familia_de_producto set mayor_precio_primero = true where id = $1", [
      deAjena.familia,
    ]);
    expect(await orden()).toEqual([g.ids[0], g.ids[1], g.ids[2]]);
  });

  it("un miembro oculto en la sucursal de la carta sale del grupo, pero sigue en el de la OTRA sucursal (aislamiento por sucursal); una familia de otra empresa no aparece", async () => {
    const mia = await montarEnsayo(c);
    const g = await gaseosas(mia);
    await q(
      "insert into disponibilidad_de_producto (empresa_id, producto_id, sucursal_id, oculto, actualizado_en) select $1, $2, sucursal_id, true, now() from vidriera_publica where id = $3",
      [mia.e.empresa, g.ids[2], mia.carta1.id],
    );
    const enLaUna = bebidas(await carta(mia.carta1.codigo));
    expect(enLaUna?.familias?.[0]?.productos.map((p) => p.productoId)).toEqual([
      g.ids[0],
      g.ids[1],
    ]);
    const enLaOtra = bebidas(await carta(mia.carta2.codigo));
    expect(enLaOtra?.familias?.[0]?.productos).toHaveLength(3);
    const ajena = await montarEnsayo(c);
    const deLaAjena = await carta(ajena.carta1.codigo);
    expect(deLaAjena.secciones.every((s) => !("familias" in s))).toBe(true);
  });

  it("un miembro quitado no sale; con uno solo publicado no hay grupo; desactivada o sin «Agrupar en la carta» sale todo suelto", async () => {
    const e = await montarEnsayo(c);
    const g = await gaseosas(e);
    await q(
      "update miembro_de_familia set quitado_en = now() where familia_id = $1 and producto_id = $2",
      [g.familia, g.ids[2]],
    );
    expect(bebidas(await carta(e.carta1.codigo))?.familias?.[0]?.productos).toHaveLength(2);
    await q("update producto set activo = false where id = $1", [g.ids[1]]);
    const b = bebidas(await carta(e.carta1.codigo));
    expect(b !== undefined && "familias" in b).toBe(false);
    await q("update producto set activo = true where id = $1", [g.ids[1]]);
    await q("update familia_de_producto set agrupar_en_vidriera = false where id = $1", [
      g.familia,
    ]);
    expect("familias" in (bebidas(await carta(e.carta1.codigo)) ?? {})).toBe(false);
    await q(
      "update familia_de_producto set agrupar_en_vidriera = true, activa = false where id = $1",
      [g.familia],
    );
    expect("familias" in (bebidas(await carta(e.carta1.codigo)) ?? {})).toBe(false);
  });

  it("miembros en secciones distintas no agrupan (la regla del orden mira a todos los miembros)", async () => {
    const e = await montarEnsayo(c);
    const g = await gaseosas(e);
    await q("update producto set seccion_de_vidriera_id = $2 where id = $1", [
      g.ids[2],
      e.secciones.platos,
    ]);
    expect("familias" in (bebidas(await carta(e.carta1.codigo)) ?? {})).toBe(false);
  });

  it("el rol público lee `nombre_en_familia` y NO su clave de comparación (0160)", async () => {
    const { rows } = await q(
      `select has_column_privilege('pedernal_publico', 'public.miembro_de_familia', 'nombre_en_familia', 'SELECT') as nombre,
              has_column_privilege('pedernal_publico', 'public.miembro_de_familia', 'nombre_en_familia_clave', 'SELECT') as clave,
              has_column_privilege('pedernal_publico', 'public.miembro_de_familia', 'nombre_en_familia', 'UPDATE') as escribe`,
    );
    expect(rows[0]).toEqual({ nombre: true, clave: false, escribe: false });
  });
});
