import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { firme } from "../integracion/stock-casos-apoyo";
import { valorDe } from "../integracion/ventas-apoyo";
import { ESCENARIOS } from "./catalogo";
import { armarElDado, type ElDado } from "./dado";

/**
 * SITUACIÓN REAL (Hoteles del Neuquén, restaurante del hotel): el mozo toca dos veces «Cobrar» o se corta la conexión y la pantalla reenvía el mismo pedido. Hay un solo cobro en la caja, un
 * solo ticket y un solo descuento de stock, tanto si el segundo pedido llega después (reintento) como si llega a la vez (doble clic).
 *
 * FUENTE: `venderYCobrar` repetido devuelve el mismo ticket (`yaExistia`; `ventas-stock.test.ts`, «venderYCobrar descuenta … y repetirlo … deja una sola salida») y la repetición de la mesa
 * (`cerrarYCobrarEnTx`, «mesa»).
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000, hookTimeout: 300_000 });

describe.skipIf(base === null)(ESCENARIOS.COBRO_REPETIDO.titulo, () => {
  let d: ElDado;
  beforeAll(async () => {
    if (base === null) return;
    d = await armarElDado(base);
  });
  afterAll(async () => {
    if (base !== null) await d.cerrar();
  });

  /** DADO una empresa con 10 kg de nalga y 20 huevos y una caja abierta. */
  const mundo = async () => {
    const empresa = await d.empresa();
    const { nalga, huevo, milanesa } = await d.milanesaConStock(empresa, {
      nalga: "10000",
      huevos: "20",
    });
    const caja = await d.cajaAbierta(empresa);
    const pedidoDe = (cantidad: string, total: string) =>
      d.pedidoDeMostrador(empresa, caja, { producto: milanesa, cantidad, total });
    return { empresa, nalga, huevo, milanesa, caja, pedidoDe };
  };

  it("CUANDO el mismo pedido llega una segunda vez ENTONCES es el mismo ticket, un solo cobro y un solo descuento", async () => {
    const { empresa, nalga, huevo, caja, pedidoDe } = await mundo();
    const pedido = pedidoDe("2", "4000.00");
    const primera = valorDe(await d.venderYCobrar(empresa, pedido));

    const repetida = valorDe(await d.venderYCobrar(empresa, pedido));

    expect(repetida).toMatchObject({ ticketId: primera.ticketId, yaExistia: true });
    expect(await d.cobrosDeLaCaja(caja)).toBe(1);
    expect(await d.esperadoDeLaCaja(caja)).toBe("4000.00");
    expect(await d.movimientosDeSalida(pedido.ejemplarId)).toBe(1);
    expect(await d.existencia(empresa, nalga.articulo)).toBe("9600.0000");
    expect(await d.existencia(empresa, huevo.articulo)).toBe("18.0000");
  });

  it("CUANDO el mismo pedido llega dos veces a la vez ENTONCES un solo cobro y un solo descuento", async () => {
    const { empresa, nalga, caja, pedidoDe } = await mundo();
    const pedido = pedidoDe("1", "2000.00");
    d.m.armarBarrera(2);
    try {
      const r = await Promise.all([
        firme(() => d.venderYCobrar(empresa, pedido)),
        firme(() => d.venderYCobrar(empresa, pedido)),
      ]);
      expect(r.every((x) => x.ok)).toBe(true);
    } finally {
      d.m.soltarBarrera();
    }

    expect(await d.cobrosDeLaCaja(caja)).toBe(1);
    expect(await d.movimientosDeSalida(pedido.ejemplarId)).toBe(1);
    expect(await d.existencia(empresa, nalga.articulo)).toBe("9800.0000");
  });
});
