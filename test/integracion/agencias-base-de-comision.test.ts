import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { baseDeLaHabitacion, type TxDeAgencias } from "../../src/modulos/agencias/publico";
import { importeATexto } from "../../src/primitivas/dinero/importe";
import { ok } from "../../src/primitivas/resultado/resultado";
import type { Transacciones } from "../../src/puertos/transacciones";
import { ayudantesDeHabitaciones } from "./consumos-apoyo";
import { montarSalon, type MundoDeSalon } from "./salon-apoyo";
import { nuevoId, valorDe, type EscenarioDeVentas } from "./ventas-apoyo";

/**
 * QUÉ ENTRA en la base de la comisión (DEC-RES-240): el alojamiento pactado (los renglones de precio de las noches, con sus descuentos) y NADA de lo cargado a la habitación (consumos del bar y, por el
 * mismo camino, el recargo de entrada temprana o salida tarde, que se carga como una venta). Previene: pagarle a una agencia comisión sobre el consumo del huésped.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

describe.skipIf(base === null)("base de la comisión de una habitación", () => {
  let m: MundoDeSalon;
  let e: EscenarioDeVentas;
  let h: ReturnType<typeof ayudantesDeHabitaciones>;

  beforeAll(async () => {
    if (base === null) return;
    m = await montarSalon(base, { conexiones: 8, cuentaCorriente: true, habitaciones: true });
    h = ayudantesDeHabitaciones(m);
    e = await m.escenario();
  });
  afterAll(async () => {
    if (base !== null) await m.cerrar();
  });

  const baseDe = async (estadiaId: string): Promise<string> =>
    valorDe(
      await (m.entorno as unknown as Transacciones<TxDeAgencias>).ejecutar(
        { contexto: e.gerente },
        async (tx) => {
          const estadia = await tx.estadias.porId(e.gerente.empresaId, estadiaId);
          if (estadia === null) throw new Error("sin estadía");
          const { base: pactado } = await baseDeLaHabitacion(tx, e.gerente, estadia, "10.00");
          return ok(importeATexto(pactado));
        },
      ),
    );

  it("el precio pactado con su descuento entra; el consumo cargado a la habitación, no", async () => {
    const estadia = await h.estadia(e.gerente, e.sucursal);
    valorDe(
      await h.casos.pactarPrecio(e.gerente, {
        id: randomUUID(),
        estadiaId: estadia,
        productoId: e.producto,
        total: "8000.00",
      }),
    );
    expect(await baseDe(estadia)).toBe("8000.00");
    valorDe(
      await m.casos.venderALaHabitacion(e.gerente, {
        cuentaId: nuevoId(),
        ejemplarId: nuevoId(),
        sucursalId: e.sucursal,
        lineas: [{ lineaId: nuevoId(), productoId: e.producto, opcionIds: [], cantidad: "1" }],
        totalEsperado: { moneda: "ARS", monto: "1000.00" },
        estadiaId: estadia,
      }),
    );
    expect((await h.cuentaDe(estadia))?.saldo).toBe("1000.00");
    expect(await baseDe(estadia)).toBe("8000.00");
  });

  it("sin precio pactado la base es cero aunque haya consumos", async () => {
    const estadia = await h.estadia(e.gerente, e.sucursal);
    valorDe(
      await m.casos.venderALaHabitacion(e.gerente, {
        cuentaId: nuevoId(),
        ejemplarId: nuevoId(),
        sucursalId: e.sucursal,
        lineas: [{ lineaId: nuevoId(), productoId: e.producto, opcionIds: [], cantidad: "1" }],
        totalEsperado: { moneda: "ARS", monto: "1000.00" },
        estadiaId: estadia,
      }),
    );
    expect(await baseDe(estadia)).toBe("0.00");
  });
});
