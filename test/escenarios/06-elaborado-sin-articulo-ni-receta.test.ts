import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { valorDe } from "../integracion/ventas-apoyo";
import { ESCENARIOS } from "./catalogo";
import { armarElDado, type ElDado } from "./dado";
import { productoDeBase } from "../integracion/catalogo-apoyo";

/**
 * CONDUCTA ACTUAL, A REVISAR (documenta lo que hace hoy el sistema; no es una decisión del dueño).
 * SITUACIÓN REAL (Hoteles del Neuquén, restaurante del hotel): la carta tiene la opción «Salsa casera» cargada sobre la salsa de tomate, que es un elaborado que nadie dio de alta en stock
 * (sin artículo y sin receta). Una mesa pide 2 milanesas de nalga (receta: 200 g de nalga) con esa salsa. La venta pasa y baja solo la receta del plato: el elaborado no baja nada. Stock avisa `INSUMO_SIN_ARTICULO`, pero el cierre de la
 * cuenta descarta los avisos de stock (`cerrar-cuenta.ts`), así que la persona no se entera. Si el dueño decide hacerlo visible o frenarlo, este escenario cambia.
 * Repetir el cierre con la misma clave no descuenta dos veces.
 *
 * FUENTE: aviso `INSUMO_SIN_ARTICULO` del paso 5 de `src/modulos/stock/dominio/explosion.ts` (E5 §3.3, la venta pasa) y `cerrar-cuenta.ts` (descarta los avisos). El caso «elaborado sin artículo CON receta» lo cubre #979.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000, hookTimeout: 300_000 });

describe.skipIf(base === null)(ESCENARIOS.ELABORADO_SIN_ARTICULO_NI_RECETA.titulo, () => {
  let d: ElDado;
  beforeAll(async () => {
    if (base === null) return;
    d = await armarElDado(base);
  });
  afterAll(async () => {
    if (base !== null) await d.cerrar();
  });

  /** DADO una empresa con nalga, la «Milanesa de nalga» a $2000 con receta y una opción que consume 1 porción de un elaborado sin artículo ni receta. */
  const mundo = async () => {
    const empresa = await d.empresa();
    const carne = await d.insumo(empresa, {
      existencia: "10000",
      unidad: "GRAMO",
      nombre: "Nalga",
    });
    const salsa = await productoDeBase(d.m.dueno, empresa.e.empresa, { clase: "ELABORADO" });
    await d.ponerNombre(salsa, "Salsa de tomate casera");
    const milanesa = await d.plato(empresa, {
      nombre: "Milanesa de nalga",
      precio: "2000",
      receta: [[carne, "200"]],
    });
    const conSalsa = await d.opcionQueConsume(empresa, milanesa, {
      nombre: "Salsa casera",
      consumos: [[salsa, "1"]],
    });
    const venta = await d.venderYCerrar(empresa, [
      { producto: milanesa, cantidad: "2", extra: { opcionIds: [conSalsa] } },
    ]);
    return { empresa, carne, venta, cerrada: valorDe(await venta.cerrar()) };
  };

  it("CUANDO vendo 2 milanesas con una salsa sin artículo ni receta ENTONCES la venta pasa y solo baja la receta del plato (400 g de nalga)", async () => {
    const { empresa, carne, venta, cerrada } = await mundo();

    expect(cerrada.yaEstabaCerrada).toBe(false);
    expect(await d.salidasDeLaVenta(venta.ejemplarId)).toEqual([
      { articulo: carne.articulo, cantidad: "-400.0000" },
    ]);
    expect(await d.existencia(empresa, carne.articulo)).toBe("9600.0000");
  });

  it("CUANDO repito el cierre de la misma venta ENTONCES no descuenta dos veces", async () => {
    const { empresa, carne, venta } = await mundo();

    valorDe(await venta.cerrar());

    expect(await d.movimientosDeSalida(venta.ejemplarId)).toBe(1);
    expect(await d.existencia(empresa, carne.articulo)).toBe("9600.0000");
  });
});
