import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { valorDe } from "../integracion/ventas-apoyo";
import { ESCENARIOS } from "./catalogo";
import { armarElDado, type ElDado } from "./dado";

/**
 * SITUACIÓN REAL (Hoteles del Neuquén, restaurante del hotel): una mesa pide en tres momentos. Primera ronda: 2 milanesas. Segunda ronda: 1 milanesa y, por error, otra más que el mozo
 * anula antes de cobrar. Se cobra todo junto en efectivo: el total es el de las 3 milanesas vigentes ($6000), el stock baja solo por ellas (600 g de nalga y 3 huevos) y una sola vez aunque el
 * cobro se repita.
 *
 * FUENTE: cuenta de la mesa con líneas anuladas (`ventas-stock.test.ts`, «solo descuenta lo que controla: una línea anulada no») y cerrar y cobrar la mesa (`cerrarYCobrarEnTx`; «mesa»).
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000, hookTimeout: 300_000 });

describe.skipIf(base === null)(ESCENARIOS.MESA_CON_VARIAS_RONDAS.titulo, () => {
  let d: ElDado;
  beforeAll(async () => {
    if (base === null) return;
    d = await armarElDado(base);
  });
  afterAll(async () => {
    if (base !== null) await d.cerrar();
  });

  it("CUANDO la mesa pide en rondas, anula una línea y cobra ENTONCES se cobran y descuentan solo las líneas vigentes, una sola vez", async () => {
    const empresa = await d.empresa();
    const { nalga, huevo, milanesa } = await d.milanesaConStock(empresa, {
      nalga: "10000",
      huevos: "20",
    });
    const caja = await d.cajaAbierta(empresa);
    const mesa = await d.abrirMesa(empresa);
    await mesa.pedir(milanesa, "2");
    await mesa.pedir(milanesa, "1");
    const equivocada = await mesa.pedir(milanesa, "1");
    await mesa.anularLinea(equivocada);
    const pedido = d.pedidoDeCobroDeMesa(empresa, caja, mesa.cuentaId, "6000.00", [
      ["EFECTIVO", "6000.00"],
    ]);

    const cobro = valorDe(await pedido.cobrar());
    const repetido = valorDe(await pedido.cobrar());

    expect(cobro).toMatchObject({ estado: "COBRADO", yaExistia: false });
    expect(repetido).toMatchObject({ ticketId: cobro.ticketId, yaExistia: true });
    expect(await d.totalDelEjemplar(pedido.ejemplarId)).toBe("6000.00");
    expect(await d.cobradoPorMedio(caja)).toEqual({ EFECTIVO: "6000.00" });
    expect(await d.cobrosDeLaCaja(caja)).toBe(1);
    expect(await d.movimientosDeSalida(pedido.ejemplarId)).toBe(1);
    expect(await d.existencia(empresa, nalga.articulo)).toBe("9400.0000");
    expect(await d.existencia(empresa, huevo.articulo)).toBe("17.0000");
  });
});
