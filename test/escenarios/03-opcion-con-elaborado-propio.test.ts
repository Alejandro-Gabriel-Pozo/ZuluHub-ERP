import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { valorDe } from "../integracion/ventas-apoyo";
import { ESCENARIOS } from "./catalogo";
import { armarElDado, type ElDado } from "./dado";

/**
 * Escenario 3: una milanesa con receta (200 g de carne) y una opción «Salsa casera» que consume 1 porción de un ELABORADO que tiene artículo de stock propio y activo (DEC-0450). Al vender 2
 * baja el artículo del elaborado (2 porciones), no sus ingredientes. Repetir el cierre con la misma clave no descuenta dos veces y otra empresa no ve ni cambia ese stock.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000, hookTimeout: 300_000 });

describe.skipIf(base === null)(ESCENARIOS.OPCION_CON_ELABORADO_PROPIO.titulo, () => {
  let d: ElDado;
  beforeAll(async () => {
    if (base === null) return;
    d = await armarElDado(base);
  });
  afterAll(async () => {
    if (base !== null) await d.cerrar();
  });

  /** DADO una empresa con carne, 10 porciones de salsa casera (elaborado con artículo propio) y la milanesa a $2000 con receta y la opción que consume 1 porción de salsa. */
  const mundo = async () => {
    const empresa = await d.empresa();
    const carne = await d.insumo(empresa, { existencia: "10000", unidad: "GRAMO" });
    const salsa = await d.insumo(empresa, { existencia: "10", clase: "ELABORADO" });
    const milanesa = await d.plato(empresa, { precio: "2000", receta: [[carne, "200"]] });
    const conSalsa = await d.opcionQueConsume(empresa, milanesa, {
      nombre: "Salsa casera",
      consumos: [[salsa.producto, "1"]],
    });
    /** CUANDO se venden 2 milanesas con salsa y se cierra la cuenta. */
    const vender = async (ejemplarId?: string) => {
      const venta = await d.venderYCerrar(
        empresa,
        [{ producto: milanesa, cantidad: "2", extra: { opcionIds: [conSalsa] } }],
        ejemplarId,
      );
      return { ...venta, cerrada: valorDe(await venta.cerrar()) };
    };
    return { empresa, carne, salsa, vender };
  };

  it("CUANDO vendo 2 milanesas con salsa casera ENTONCES bajan 2 porciones de salsa (su artículo) y 400 g de carne", async () => {
    const { empresa, carne, salsa, vender } = await mundo();

    const venta = await vender();

    const salidas = await d.salidasDeLaVenta(venta.ejemplarId);
    expect(salidas).toHaveLength(2);
    expect(salidas).toEqual(
      expect.arrayContaining([
        { articulo: salsa.articulo, cantidad: "-2.0000" },
        { articulo: carne.articulo, cantidad: "-400.0000" },
      ]),
    );
    expect(await d.existencia(empresa, salsa.articulo)).toBe("8.0000");
    expect(await d.existencia(empresa, carne.articulo)).toBe("9600.0000");
  });

  it("CUANDO repito el cierre de la misma venta ENTONCES no descuenta dos veces", async () => {
    const { empresa, salsa, vender } = await mundo();
    const venta = await vender();

    const repetida = valorDe(await venta.cerrar());

    expect(repetida).toMatchObject({ ticketId: venta.cerrada.ticketId, yaEstabaCerrada: true });
    expect(await d.movimientosDeSalida(venta.ejemplarId)).toBe(1);
    expect(await d.existencia(empresa, salsa.articulo)).toBe("8.0000");
  });

  it("CUANDO otra empresa mira o intenta mover ese stock ENTONCES no ve nada y su intento se rechaza", async () => {
    const { empresa, salsa, vender } = await mundo();
    const otra = await d.empresa();
    await vender();

    const lo = await d.queLaOtraEmpresaNoVeNiCambia(empresa, otra, salsa);

    expect(lo).toEqual({
      articulosAjenosQueVe: 0,
      depositoAjenoQueVe: 0,
      intento: { ok: false, error: "DEPOSITO_NO_ENCONTRADO" },
    });
    expect(await d.existencia(empresa, salsa.articulo)).toBe("8.0000");
  });
});
