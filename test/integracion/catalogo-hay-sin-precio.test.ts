import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  grupoDeBase,
  montarCatalogo,
  nombreAlAzarDeProducto,
  nuevoId,
  valorDe,
  type EscenarioDeCatalogo,
} from "./catalogo-apoyo";

/**
 * `hayProductosSinPrecio` (Inicio, «Lo que falta»): con la base real. La regla de «Sin precio» es UNA (`precioDeListaDe`) y la repite el SQL de `hayVendiblesSinPrecio`: acá se comprueba que COINCIDEN con la lista de Productos
 * en cada situación (sin productos, vendible sin precio, con precio, con variante activa o apagada, desactivado, que no se vende), que otra empresa no la enciende ni la apaga y que repetirla da lo mismo sin escribir.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

describe.skipIf(base === null)("catálogo: hayProductosSinPrecio", () => {
  let c: Awaited<ReturnType<typeof montarCatalogo>>;
  let e: EscenarioDeCatalogo;
  let otra: EscenarioDeCatalogo;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarCatalogo(base);
    e = await c.escenario();
    otra = await c.escenario();
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  const nuevoProducto = async (escenario: EscenarioDeCatalogo, claseDeUso = "VENDIBLE") =>
    valorDe(
      await c.casos.crearProducto(escenario.gerente, {
        id: nuevoId(),
        claseDeUso,
        nombre: nombreAlAzarDeProducto(),
        unidadBaseId: "UNIDAD",
        ...(claseDeUso === "VENDIBLE" ? { alicuota: "21" } : {}),
      }),
    ).productoId;
  const ponerPrecio = async (
    escenario: EscenarioDeCatalogo,
    productoId: string,
    precio: string | null,
  ) => {
    const ultima = (
      await c.filas(
        "select id from precio_de_venta where producto_id = $1 and opcion_id is null and sucursal_id is null order by vigente_desde desc limit 1",
        [productoId],
      )
    )[0]?.["id"] as string | undefined;
    valorDe(
      await c.casos.cambiarPrecio(escenario.gerente, {
        precioId: nuevoId(),
        productoId,
        opcionId: null,
        sucursalId: null,
        precioIdEsperado: ultima ?? null,
        precio,
      }),
    );
  };
  const pendiente = async (escenario: EscenarioDeCatalogo) =>
    valorDe(await c.consultas.hayProductosSinPrecio(escenario.gerente));
  /** Lo que dice la lista: ¿algún producto ACTIVO muestra «Sin precio»? */
  const segunLaLista = async (escenario: EscenarioDeCatalogo) =>
    valorDe(await c.consultas.listarProductos(escenario.gerente, { activo: true })).productos.some(
      (p) => p.precio?.tipo === "SIN_PRECIO",
    );
  const coinciden = async (escenario: EscenarioDeCatalogo) => {
    const hay = await pendiente(escenario);
    expect(hay).toBe(await segunLaLista(escenario));
    return hay;
  };

  it("sin productos no hay; vendible sin precio sí; con precio no (también si cambia)", async () => {
    expect(await coinciden(e)).toBe(false);
    const p = await nuevoProducto(e);
    expect(await coinciden(e)).toBe(true);
    await ponerPrecio(e, p, "1500");
    expect(await coinciden(e)).toBe(false);
    await ponerPrecio(e, p, "1800");
    expect(await coinciden(e)).toBe(false);
  });

  it("un producto desactivado, uno con variante activa (según tamaño) o uno que no se vende no cuentan; con la variante apagada, sí", async () => {
    const solo = await c.escenario();
    expect(await coinciden(solo)).toBe(false);
    const desactivado = await nuevoProducto(solo);
    valorDe(await c.casos.desactivarProducto(solo.gerente, { productoId: desactivado }));
    expect(await coinciden(solo)).toBe(false);

    const conVariante = await nuevoProducto(solo);
    const grupo = await grupoDeBase(c.dueno, solo.empresa, conVariante, { clase: "VARIANTE" });
    expect(await coinciden(solo)).toBe(false);
    await c.dueno.query("update grupo_de_elecciones set activo = false where id = $1", [grupo]);
    expect(await coinciden(solo)).toBe(true);

    const insumo = await c.escenario();
    await nuevoProducto(insumo, "MATERIA_PRIMA");
    expect(await coinciden(insumo)).toBe(false);
  });

  it("otra empresa con productos sin precio no la enciende, y la que tiene precio no la apaga", async () => {
    const limpia = await c.escenario();
    const ajena = await c.escenario();
    await nuevoProducto(ajena);
    expect(await coinciden(ajena)).toBe(true);
    expect(await pendiente(limpia)).toBe(false);
    const conPrecio = await nuevoProducto(limpia);
    await ponerPrecio(limpia, conPrecio, "900");
    expect(await pendiente(limpia)).toBe(false);
    expect(await pendiente(ajena)).toBe(true);
  });

  it("repetirla da lo mismo y no escribe nada (lectura); el operador la ve (productos.ver)", async () => {
    const escritasAntes = await c.contar(
      "select count(*) as n from auditoria_empresa where empresa_id = $1",
      [e.empresa],
    );
    const uno = await pendiente(e);
    expect(await pendiente(e)).toBe(uno);
    expect(valorDe(await c.consultas.hayProductosSinPrecio(e.operador))).toBe(uno);
    expect(
      await c.contar("select count(*) as n from auditoria_empresa where empresa_id = $1", [
        e.empresa,
      ]),
    ).toBe(escritasAntes);
  });

  it("dos lecturas a la vez mientras se pone el precio responden bien las dos (nunca un error)", async () => {
    const nueva = await c.escenario();
    const p = await nuevoProducto(nueva);
    const [a, b] = await Promise.all([
      c.consultas.hayProductosSinPrecio(nueva.gerente),
      c.consultas.hayProductosSinPrecio(nueva.gerente),
      ponerPrecio(nueva, p, "700"),
    ]);
    expect(typeof valorDe(a)).toBe("boolean");
    expect(typeof valorDe(b)).toBe("boolean");
    expect(await coinciden(nueva)).toBe(false);
  });
});
