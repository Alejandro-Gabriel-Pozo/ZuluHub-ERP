import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { valorDe } from "../integracion/ventas-apoyo";
import { ESCENARIOS } from "./catalogo";
import { armarElDado, type ElDado } from "./dado";

/**
 * CONDUCTA ACTUAL, A REVISAR (documenta lo que hace hoy el sistema; no es una decisión del dueño).
 * SITUACIÓN REAL (Hoteles del Neuquén, restaurante del hotel): la «Ensalada mixta» está en la carta sin receta ni artículo de stock, y tiene la opción «Extra queso» que consume 100 g de
 * queso rallado. Una mesa pide 2 ensaladas con extra queso. La venta pasa y el queso NO baja: `controlaStock` se sella al agregar la línea y el plato no controla stock, así que el cierre no mira sus opciones.
 * Si el dueño decide que la opción debe descontar aunque el plato no tenga receta, este escenario cambia.
 * Repetir el cierre con la misma clave no cambia nada.
 *
 * FUENTE: `controlaStock` se sella al agregar la línea (`src/modulos/ventas`, E4/E5-T12; `ventas-stock.test.ts` «solo descuenta lo que controla») y el paso 4 de `explosion.ts` (FALTA_RECETA no frena la venta).
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000, hookTimeout: 300_000 });

describe.skipIf(base === null)(ESCENARIOS.PLATO_SIN_RECETA_CON_OPCION_QUE_CONSUME.titulo, () => {
  let d: ElDado;
  beforeAll(async () => {
    if (base === null) return;
    d = await armarElDado(base);
  });
  afterAll(async () => {
    if (base !== null) await d.cerrar();
  });

  /** DADO una empresa con 5 kg de queso rallado y la «Ensalada mixta» a $2000 sin receta ni artículo, con una opción «Extra queso» que consume 100 g. */
  const mundo = async () => {
    const empresa = await d.empresa();
    const queso = await d.insumo(empresa, {
      existencia: "5000",
      unidad: "GRAMO",
      nombre: "Queso rallado",
    });
    const plato = await d.m.productoVendible(empresa.e.empresa, "2000");
    await d.ponerNombre(plato, "Ensalada mixta");
    const extra = await d.opcionQueConsume(empresa, plato, {
      nombre: "Extra queso",
      consumos: [[queso.producto, "100"]],
    });
    const venta = await d.venderYCerrar(empresa, [
      { producto: plato, cantidad: "2", extra: { opcionIds: [extra] } },
    ]);
    return { empresa, queso, venta, cerrada: valorDe(await venta.cerrar()) };
  };

  it("CUANDO vendo 2 platos sin receta con extra queso ENTONCES la venta pasa y el queso no baja", async () => {
    const { empresa, queso, venta, cerrada } = await mundo();

    expect(cerrada.yaEstabaCerrada).toBe(false);
    expect(await d.movimientosDeSalida(venta.ejemplarId)).toBe(0);
    expect(await d.existencia(empresa, queso.articulo)).toBe("5000.0000");
  });

  it("CUANDO repito el cierre de la misma venta ENTONCES sigue sin cambiar nada", async () => {
    const { empresa, queso, venta } = await mundo();

    const repetida = valorDe(await venta.cerrar());

    expect(repetida.yaEstabaCerrada).toBe(true);
    expect(await d.movimientosDeSalida(venta.ejemplarId)).toBe(0);
    expect(await d.existencia(empresa, queso.articulo)).toBe("5000.0000");
  });
});
