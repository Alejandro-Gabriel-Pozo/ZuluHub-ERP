import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { valorDe } from "../integracion/ventas-apoyo";
import { ESCENARIOS } from "./catalogo";
import { armarElDado, type ElDado } from "./dado";

/**
 * SITUACIÓN REAL (Hoteles del Neuquén, restaurante del hotel): la mesa pide 2 milanesas napolitanas ($4000) y paga $3000 en efectivo y $1000 con tarjeta de débito. La caja suma cada
 * medio por su importe, la mesa queda cobrada y cerrada, y el stock baja una sola vez (400 g de nalga y 2 huevos). Lo mismo en el mostrador (`venderYCobrar`).
 *
 * FUENTE: cerrar y cobrar la mesa con stock (`cerrarYCobrarEnTx`; `ventas-stock.test.ts`, «mesa»), cobro con varios medios (`ventas-cobro.test.ts`, «cobrar: … dos medios») y venta y cobro en el
 * mostrador (`ventas-anular-cobrado.test.ts`).
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000, hookTimeout: 300_000 });

describe.skipIf(base === null)(ESCENARIOS.COBRO_DE_MESA_CON_DOS_MEDIOS.titulo, () => {
  let d: ElDado;
  beforeAll(async () => {
    if (base === null) return;
    d = await armarElDado(base);
  });
  afterAll(async () => {
    if (base !== null) await d.cerrar();
  });

  /** DADO una empresa con 10 kg de nalga y 20 huevos, una caja abierta y 2 milanesas napolitanas cargadas en la mesa. */
  const mundo = async () => {
    const empresa = await d.empresa();
    const { nalga, huevo, milanesa } = await d.milanesaConStock(empresa, {
      nalga: "10000",
      huevos: "20",
    });
    const caja = await d.cajaAbierta(empresa);
    const mesa = await d.venderYCerrar(empresa, [{ producto: milanesa, cantidad: "2" }]);
    return { empresa, nalga, huevo, milanesa, caja, mesa };
  };

  it("CUANDO cobro la mesa con efectivo y tarjeta ENTONCES la caja suma por medio, la mesa queda cobrada y el stock baja una sola vez", async () => {
    const { empresa, nalga, huevo, caja, mesa } = await mundo();
    const pedido = d.pedidoDeCobroDeMesa(empresa, caja, mesa.cuentaId, "4000.00", [
      ["EFECTIVO", "3000.00"],
      ["TARJETA_DEBITO", "1000.00"],
    ]);

    const cobro = valorDe(await pedido.cobrar());

    expect(cobro).toMatchObject({ estado: "COBRADO", yaExistia: false });
    expect(await d.cobradoPorMedio(caja)).toEqual({
      EFECTIVO: "3000.00",
      TARJETA_DEBITO: "1000.00",
    });
    expect(await d.esperadoDeLaCaja(caja)).toBe("4000.00");
    expect(await d.totalDelEjemplar(pedido.ejemplarId)).toBe("4000.00");
    expect(await d.movimientosDeSalida(pedido.ejemplarId)).toBe(1);
    expect(await d.existencia(empresa, nalga.articulo)).toBe("9600.0000");
    expect(await d.existencia(empresa, huevo.articulo)).toBe("18.0000");
  });

  it("CUANDO vendo y cobro lo mismo en el mostrador con dos medios ENTONCES la caja y el stock quedan igual", async () => {
    const { empresa, nalga, huevo, milanesa, caja } = await mundo();
    const pedido = d.pedidoDeMostrador(empresa, caja, {
      producto: milanesa,
      cantidad: "2",
      total: "4000.00",
      medios: [
        ["EFECTIVO", "3000.00"],
        ["TARJETA_DEBITO", "1000.00"],
      ],
    });

    const venta = valorDe(await d.venderYCobrar(empresa, pedido));

    expect(venta).toMatchObject({ estado: "COBRADO", yaExistia: false });
    expect(await d.cobradoPorMedio(caja)).toEqual({
      EFECTIVO: "3000.00",
      TARJETA_DEBITO: "1000.00",
    });
    expect(await d.existencia(empresa, nalga.articulo)).toBe("9600.0000");
    expect(await d.existencia(empresa, huevo.articulo)).toBe("18.0000");
  });
});
