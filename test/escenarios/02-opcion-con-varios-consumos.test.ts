import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { valorDe } from "../integracion/ventas-apoyo";
import { ESCENARIOS } from "./catalogo";
import { armarElDado, type ElDado } from "./dado";

/**
 * Escenario 2: una milanesa con receta (200 g de carne) y una opción «Guarnición: papas rústicas» cuyo «Qué consume» tiene VARIAS líneas de productos directos (200 g de papa y 15 ml
 * de aceite). Al vender 2 con la guarnición bajan, además de la receta, la papa y el aceite en la cantidad exacta y en su unidad base.
 * Repetir el cierre con la misma clave no descuenta dos veces y otra empresa no ve ni cambia ese stock.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000, hookTimeout: 300_000 });

describe.skipIf(base === null)(ESCENARIOS.OPCION_CON_VARIOS_CONSUMOS.titulo, () => {
  let d: ElDado;
  beforeAll(async () => {
    if (base === null) return;
    d = await armarElDado(base);
  });
  afterAll(async () => {
    if (base !== null) await d.cerrar();
  });

  /** DADO una empresa con carne, papa y aceite, y la milanesa a $2000 con receta (200 g de carne) y la guarnición que consume 200 g de papa y 15 ml de aceite. */
  const mundo = async () => {
    const empresa = await d.empresa();
    const carne = await d.insumo(empresa, { existencia: "10000", unidad: "GRAMO" });
    const papa = await d.insumo(empresa, { existencia: "5000", unidad: "GRAMO" });
    const aceite = await d.insumo(empresa, { existencia: "2000", unidad: "MILILITRO" });
    const milanesa = await d.plato(empresa, { precio: "2000", receta: [[carne, "200"]] });
    const guarnicion = await d.opcionQueConsume(empresa, milanesa, {
      nombre: "Guarnición: papas rústicas",
      consumos: [
        [papa.producto, "200"],
        [aceite.producto, "15"],
      ],
    });
    /** CUANDO se venden 2 milanesas con la guarnición y se cierra la cuenta. */
    const vender = async (ejemplarId?: string) => {
      const venta = await d.venderYCerrar(
        empresa,
        [{ producto: milanesa, cantidad: "2", extra: { opcionIds: [guarnicion] } }],
        ejemplarId,
      );
      return { ...venta, cerrada: valorDe(await venta.cerrar()) };
    };
    return { empresa, carne, papa, aceite, vender };
  };

  it("CUANDO vendo 2 milanesas con la guarnición ENTONCES bajan 400 g de carne, 400 g de papa y 30 ml de aceite", async () => {
    const { empresa, carne, papa, aceite, vender } = await mundo();

    const venta = await vender();

    const salidas = await d.salidasDeLaVenta(venta.ejemplarId);
    expect(salidas).toHaveLength(3);
    expect(salidas).toEqual(
      expect.arrayContaining([
        { articulo: carne.articulo, cantidad: "-400.0000" },
        { articulo: papa.articulo, cantidad: "-400.0000" },
        { articulo: aceite.articulo, cantidad: "-30.0000" },
      ]),
    );
    expect(await d.existencia(empresa, carne.articulo)).toBe("9600.0000");
    expect(await d.existencia(empresa, papa.articulo)).toBe("4600.0000");
    expect(await d.existencia(empresa, aceite.articulo)).toBe("1970.0000");
  });

  it("CUANDO repito el cierre de la misma venta ENTONCES no descuenta dos veces", async () => {
    const { empresa, papa, aceite, vender } = await mundo();
    const venta = await vender();

    const repetida = valorDe(await venta.cerrar());

    expect(repetida).toMatchObject({ ticketId: venta.cerrada.ticketId, yaEstabaCerrada: true });
    expect(await d.movimientosDeSalida(venta.ejemplarId)).toBe(1);
    expect(await d.existencia(empresa, papa.articulo)).toBe("4600.0000");
    expect(await d.existencia(empresa, aceite.articulo)).toBe("1970.0000");
  });

  it("CUANDO otra empresa mira o intenta mover ese stock ENTONCES no ve nada y su intento se rechaza", async () => {
    const { empresa, papa, vender } = await mundo();
    const otra = await d.empresa();
    await vender();

    const lo = await d.queLaOtraEmpresaNoVeNiCambia(empresa, otra, papa);

    expect(lo).toEqual({
      articulosAjenosQueVe: 0,
      depositoAjenoQueVe: 0,
      intento: { ok: false, error: "DEPOSITO_NO_ENCONTRADO" },
    });
    expect(await d.existencia(empresa, papa.articulo)).toBe("4600.0000");
  });
});
