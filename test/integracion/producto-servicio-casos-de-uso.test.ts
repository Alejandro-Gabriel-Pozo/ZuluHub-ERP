import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  montarCatalogo,
  nombreAlAzarDeProducto,
  nuevoId,
  productoDeBase,
  valorDe,
  type EscenarioDeCatalogo,
} from "./catalogo-apoyo";
import { montarStock } from "./stock-casos-apoyo";

/**
 * Producto de tipo servicio (0426) por los casos de uso reales: el alta (solo vendible, idempotente también en el tipo) y el control de stock,
 * que lo rechaza con el mensaje de «esa clase no lleva stock». Las restricciones de la base se prueban en `producto-servicio-migracion.test.ts`.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 120_000 });

describe.skipIf(base === null)("producto de tipo servicio: alta y stock", () => {
  let c: Awaited<ReturnType<typeof montarCatalogo>>;
  let s: Awaited<ReturnType<typeof montarStock>>;
  let e: EscenarioDeCatalogo;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarCatalogo(base);
    e = await c.escenario();
    s = await montarStock(base);
  });
  afterAll(async () => {
    if (base === null) return;
    await s.cerrar();
    await c.cerrar();
  });

  const alta = (extra: Record<string, unknown> = {}) => ({
    id: nuevoId(),
    claseDeUso: "VENDIBLE",
    tipo: "SERVICIO",
    nombre: nombreAlAzarDeProducto(),
    unidadBaseId: "UNIDAD",
    alicuota: "21",
    ...extra,
  });
  const tipoDe = async (id: string) =>
    (await c.filas("select tipo from producto where id = $1", [id]))[0]?.["tipo"];

  it("se crea como servicio; repetir es `yaExistia` y con otro tipo es `ID_REUTILIZADO`", async () => {
    const pedido = alta();
    expect(valorDe(await c.casos.crearProducto(e.gerente, pedido)).yaExistia).toBe(false);
    expect(await tipoDe(pedido.id)).toBe("SERVICIO");
    expect(valorDe(await c.casos.crearProducto(e.gerente, pedido)).yaExistia).toBe(true);
    expect(await c.casos.crearProducto(e.gerente, { ...pedido, tipo: "BIEN" })).toEqual({
      ok: false,
      error: "ID_REUTILIZADO",
    });
  });

  it("sin decir el tipo es un bien; un servicio que no es vendible y un tipo desconocido se rechazan sin escribir", async () => {
    const bien = alta({ tipo: undefined });
    valorDe(await c.casos.crearProducto(e.gerente, bien));
    expect(await tipoDe(bien.id)).toBe("BIEN");
    for (const extra of [{ claseDeUso: "INSUMO", alicuota: undefined }, { tipo: "OTRO" }]) {
      const pedido = alta(extra);
      expect(await c.casos.crearProducto(e.gerente, pedido)).toEqual({
        ok: false,
        error: "CLASE_INVALIDA",
      });
      expect(await tipoDe(pedido.id)).toBeUndefined();
    }
  });

  it("controlar el stock de un servicio es `CLASE_NO_CONTROLABLE` y no crea artículo", async () => {
    const st = await s.escenario();
    const servicio = await productoDeBase(s.dueno, st.empresa, { tipo: "SERVICIO" });
    expect(await s.casos.controlarArticulo(st.gerente, { productoId: servicio })).toEqual({
      ok: false,
      error: "CLASE_NO_CONTROLABLE",
    });
    const { rows } = await s.dueno.query("select 1 from articulo_de_stock where producto_id = $1", [
      servicio,
    ]);
    expect(rows).toHaveLength(0);
  });
});
