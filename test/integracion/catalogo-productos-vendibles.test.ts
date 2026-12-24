import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { montarCatalogo, nuevoId, valorDe, type EscenarioDeCatalogo } from "./catalogo-apoyo";

/**
 * `productosVendibles` (para elegir el concepto de una tarifa): solo id y nombre de los productos activos que se venden, aunque no tengan precio; nunca los de otra empresa ni los desactivados.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 120_000 });

describe.skipIf(base === null)("catálogo: productosVendibles", () => {
  let c: Awaited<ReturnType<typeof montarCatalogo>>;
  let mia: EscenarioDeCatalogo;
  let otra: EscenarioDeCatalogo;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarCatalogo(base);
    mia = await c.escenario();
    otra = await c.escenario();
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  const crear = async (
    e: EscenarioDeCatalogo,
    nombre: string,
    claseDeUso: "VENDIBLE" | "MATERIA_PRIMA" = "VENDIBLE",
  ) =>
    valorDe(
      await c.casos.crearProducto(e.gerente, {
        id: nuevoId(),
        claseDeUso,
        nombre,
        unidadBaseId: "UNIDAD",
        alicuota: "21",
      }),
    ).productoId;

  it("trae los vendibles activos sin precio, con solo id y nombre; ni insumos, ni desactivados, ni de otra empresa", async () => {
    const alojamiento = await crear(mia, "Alojamiento sin precio");
    await crear(mia, "Harina de la prueba", "MATERIA_PRIMA");
    const baja = await crear(mia, "Cochera vieja");
    valorDe(await c.casos.desactivarProducto(mia.gerente, { productoId: baja }));
    await crear(otra, "Alojamiento ajeno");

    const lista = valorDe(await c.consultas.productosVendibles(mia.gerente));
    expect(lista).toEqual([{ id: alojamiento, nombre: "Alojamiento sin precio" }]);
    expect(valorDe(await c.consultas.productosVendibles(mia.operador))).toEqual(lista);
  });
});
