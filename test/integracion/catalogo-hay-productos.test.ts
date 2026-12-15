import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  montarCatalogo,
  nombreAlAzarDeProducto,
  nuevoId,
  valorDe,
  type EscenarioDeCatalogo,
} from "./catalogo-apoyo";

/**
 * `hayProductos` (Inicio, «Lo que falta»): con la base real y los casos de uso reales. Cero productos: no hay; con uno (activo o desactivado) sí; los productos de OTRA empresa no la apagan (aislamiento);
 * repetirla da lo mismo y no escribe nada (lectura); dos lecturas a la vez, mientras se carga el primero, solo ven un estado válido (nunca un error).
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 120_000 });

describe.skipIf(base === null)("catálogo: hayProductos", () => {
  let c: Awaited<ReturnType<typeof montarCatalogo>>;
  let vacia: EscenarioDeCatalogo;
  let otra: EscenarioDeCatalogo;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarCatalogo(base);
    vacia = await c.escenario();
    otra = await c.escenario();
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  const nuevoProducto = async (escenario: EscenarioDeCatalogo) =>
    valorDe(
      await c.casos.crearProducto(escenario.gerente, {
        id: nuevoId(),
        claseDeUso: "VENDIBLE",
        nombre: nombreAlAzarDeProducto(),
        unidadBaseId: "UNIDAD",
        alicuota: "21",
      }),
    ).productoId;

  it("sin productos no hay; los de otra empresa no la apagan; con uno hay, también desactivado", async () => {
    expect(valorDe(await c.consultas.hayProductos(vacia.gerente))).toBe(false);
    await nuevoProducto(otra);
    expect(valorDe(await c.consultas.hayProductos(otra.gerente))).toBe(true);
    expect(valorDe(await c.consultas.hayProductos(vacia.gerente))).toBe(false);

    const propio = await nuevoProducto(vacia);
    expect(valorDe(await c.consultas.hayProductos(vacia.gerente))).toBe(true);
    valorDe(await c.casos.desactivarProducto(vacia.gerente, { productoId: propio }));
    expect(valorDe(await c.consultas.hayProductos(vacia.gerente))).toBe(true);
  });

  it("repetirla da lo mismo y no escribe nada; el operador la ve (productos.ver)", async () => {
    const escritasAntes = await c.contar(
      "select count(*) as n from auditoria_empresa where empresa_id = $1",
      [vacia.empresa],
    );
    const uno = valorDe(await c.consultas.hayProductos(vacia.gerente));
    expect(valorDe(await c.consultas.hayProductos(vacia.gerente))).toBe(uno);
    expect(valorDe(await c.consultas.hayProductos(vacia.operador))).toBe(uno);
    expect(
      await c.contar("select count(*) as n from auditoria_empresa where empresa_id = $1", [
        vacia.empresa,
      ]),
    ).toBe(escritasAntes);
  });

  it("dos lecturas a la vez mientras se carga el primer producto responden bien las dos (falso o verdadero, nunca un error)", async () => {
    const nueva = await c.escenario();
    const [antes, durante, creado] = await Promise.all([
      c.consultas.hayProductos(nueva.gerente),
      c.consultas.hayProductos(nueva.gerente),
      nuevoProducto(nueva),
    ]);
    expect(typeof valorDe(antes)).toBe("boolean");
    expect(typeof valorDe(durante)).toBe("boolean");
    expect(creado).toBeTruthy();
    expect(valorDe(await c.consultas.hayProductos(nueva.gerente))).toBe(true);
  });
});
