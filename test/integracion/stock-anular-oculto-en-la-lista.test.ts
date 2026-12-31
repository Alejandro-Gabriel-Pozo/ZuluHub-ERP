import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { disponibilidadDeBase } from "./carta-publica-apoyo";
import {
  montarStock,
  nuevoId,
  valorDe,
  type EscenarioDeStock,
  type MontajeDeStock,
} from "./stock-casos-apoyo";

/**
 * Anular un movimiento a mano que le devuelve stock a un producto oculto (DEC-STK-041): la lista de Movimientos, pidiendo esa anulación, nombra el producto; con otro depósito, otra empresa u otro movimiento, nada.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

describe.skipIf(base === null)("stock: aviso de oculto al anular", () => {
  let c: MontajeDeStock;
  let e: EscenarioDeStock;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarStock(base);
    e = await c.escenario();
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  it("anular una salida de un producto que después se ocultó nombra el producto, solo en su depósito y su empresa", async () => {
    const dep = await c.deposito(e);
    const n = await c.articulo(e);
    const renglones = [{ productoId: n.producto, cantidad: "2", unidadId: "UNIDAD" }];
    const comun = { depositoId: dep, renglones };
    valorDe(
      await c.casos.registrarEntrada(e.gerente, {
        ...comun,
        clave: nuevoId(),
        motivo: "OTRA_ENTRADA",
      }),
    );
    const salida = valorDe(
      await c.casos.registrarSalida(e.gerente, { ...comun, clave: nuevoId(), motivo: "MERMA" }),
    );
    await disponibilidadDeBase(c.dueno, e.empresa, n.producto, null, true);
    const anulacion = valorDe(
      await c.casos.anularMovimiento(e.gerente, {
        clave: nuevoId(),
        movimientoId: salida.movimientoId,
        detalle: "Mal cargada",
      }),
    );
    expect(anulacion.depositoId).toBe(dep);
    const ocultos = async (quien = e.gerente, depositoId = dep, id = anulacion.anulacionId) =>
      valorDe(await c.consultas.movimientosDelDeposito(quien, { depositoId, anulacionId: id }))
        .ocultos;
    expect(await ocultos()).toHaveLength(1);
    expect(await ocultos(e.gerente, await c.deposito(e))).toEqual([]);
    expect(await ocultos(e.gerente, dep, salida.movimientoId)).toEqual([]);
    const ajena = await c.escenario();
    expect(await ocultos(ajena.gerente)).toEqual([]);
  });
});
