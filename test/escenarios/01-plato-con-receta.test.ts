import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { valorDe } from "../integracion/ventas-apoyo";
import { ESCENARIOS } from "./catalogo";
import { armarElDado, type ElDado } from "./dado";

/**
 * Escenario 1: una milanesa con receta (200 g de carne y un pan) se vende de a 2 en el mostrador. Baja de stock el doble de cada ingrediente, en su unidad base y con cantidades exactas,
 * el ticket queda cobrado en la caja, repetir el mismo pedido no descuenta otra vez y otra empresa no ve ni cambia ese stock.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000, hookTimeout: 300_000 });

describe.skipIf(base === null)(ESCENARIOS.PLATO_CON_RECETA.titulo, () => {
  let d: ElDado;
  beforeAll(async () => {
    if (base === null) return;
    d = await armarElDado(base);
  });
  afterAll(async () => {
    if (base !== null) await d.cerrar();
  });

  /** DADO una empresa con 10 kg de carne y 20 panes, una milanesa a $2000 que lleva 200 g de carne y 1 pan, y una caja abierta. */
  const mundo = async () => {
    const empresa = await d.empresa();
    const carne = await d.insumo(empresa, { existencia: "10000", unidad: "GRAMO" });
    const pan = await d.insumo(empresa, { existencia: "20" });
    const milanesa = await d.plato(empresa, {
      precio: "2000",
      receta: [
        [carne, "200"],
        [pan, "1"],
      ],
    });
    const caja = await d.cajaAbierta(empresa);
    return { empresa, carne, pan, milanesa, caja };
  };

  it("CUANDO vendo 2 milanesas ENTONCES bajan 400 g de carne y 2 panes, y el ticket queda cobrado en la caja", async () => {
    const { empresa, carne, pan, milanesa, caja } = await mundo();
    const pedido = d.pedidoDeMostrador(empresa, caja, {
      producto: milanesa,
      cantidad: "2",
      total: "4000.00",
    });

    const venta = valorDe(await d.venderYCobrar(empresa, pedido));

    expect(venta).toMatchObject({ estado: "COBRADO", yaExistia: false });
    const salidas = await d.salidasDeLaVenta(pedido.ejemplarId);
    expect(salidas).toHaveLength(2);
    expect(salidas).toEqual(
      expect.arrayContaining([
        { articulo: carne.articulo, cantidad: "-400.0000" },
        { articulo: pan.articulo, cantidad: "-2.0000" },
      ]),
    );
    expect(await d.existencia(empresa, carne.articulo)).toBe("9600.0000");
    expect(await d.existencia(empresa, pan.articulo)).toBe("18.0000");
    expect(await d.totalDelEjemplar(pedido.ejemplarId)).toBe("4000.00");
    expect(await d.cajasDelCobro(venta.ticketId)).toEqual([caja.cajaId]);
  });

  it("CUANDO repito la misma venta (mismo pedido, clic doble o reintento) ENTONCES no descuenta ni cobra dos veces", async () => {
    const { empresa, carne, pan, milanesa, caja } = await mundo();
    const pedido = d.pedidoDeMostrador(empresa, caja, {
      producto: milanesa,
      cantidad: "2",
      total: "4000.00",
    });
    const primera = valorDe(await d.venderYCobrar(empresa, pedido));

    const repetida = valorDe(await d.venderYCobrar(empresa, pedido));

    expect(repetida).toMatchObject({ ticketId: primera.ticketId, yaExistia: true });
    expect(await d.movimientosDeSalida(pedido.ejemplarId)).toBe(1);
    expect(await d.existencia(empresa, carne.articulo)).toBe("9600.0000");
    expect(await d.existencia(empresa, pan.articulo)).toBe("18.0000");
    expect(await d.cajasDelCobro(primera.ticketId)).toEqual([caja.cajaId]);
  });

  it("CUANDO otra empresa mira o intenta mover ese stock ENTONCES no ve nada y su intento se rechaza", async () => {
    const { empresa, carne, milanesa, caja } = await mundo();
    const otra = await d.empresa();
    valorDe(
      await d.venderYCobrar(
        empresa,
        d.pedidoDeMostrador(empresa, caja, { producto: milanesa, cantidad: "1", total: "2000.00" }),
      ),
    );

    const lo = await d.queLaOtraEmpresaNoVeNiCambia(empresa, otra, carne);

    expect(lo).toEqual({
      articulosAjenosQueVe: 0,
      depositoAjenoQueVe: 0,
      intento: { ok: false, error: "DEPOSITO_NO_ENCONTRADO" },
    });
    expect(await d.existencia(empresa, carne.articulo)).toBe("9800.0000");
  });
});
