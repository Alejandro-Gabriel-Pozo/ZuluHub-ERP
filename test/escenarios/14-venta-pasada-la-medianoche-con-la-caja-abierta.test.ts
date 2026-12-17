import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { valorDe } from "../integracion/ventas-apoyo";
import { ESCENARIOS } from "./catalogo";
import { armarElDado, type ElDado } from "./dado";

/**
 * CONDUCTA ACTUAL, A REVISAR (documenta lo que hace hoy el sistema; no es una decisión del dueño).
 * SITUACIÓN REAL (Hoteles del Neuquén, restaurante del hotel): el turno noche no cierra su caja a las 00:00 y sigue vendiendo. A las 00:10 del 10 una mesa paga con la caja que se abrió
 * el 9: la venta cobrada queda en la jornada de la SESIÓN de caja (el 9), aunque el reloj de Argentina ya diga 10; si en cambio se cierra la cuenta sin cobrar a la misma hora, el ticket
 * queda en el día del reloj (el 10). Es la regla de P17, que la prueba existente fija a propósito; acá se deja visible porque un cajero que olvida cerrar la caja suma las ventas del día
 * nuevo al día viejo, y el dueño puede querer otra cosa (por ejemplo, avisar o forzar el cierre).
 *
 * FUENTE: P17 de `test/integracion/ventas-cobro.test.ts` («con la caja abierta pasada la hora de corte, venderYCobrar toma la jornada de la SESIÓN y cerrarCuenta sin cobro la del reloj»).
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000, hookTimeout: 300_000 });

describe.skipIf(base === null)(
  ESCENARIOS.VENTA_PASADA_LA_MEDIANOCHE_CON_LA_CAJA_ABIERTA.titulo,
  () => {
    let d: ElDado;
    beforeAll(async () => {
      if (base === null) return;
      d = await armarElDado(base);
    });
    afterAll(async () => {
      if (base !== null) await d.cerrar();
    });

    /** DADO una empresa con stock de milanesas y una caja abierta el 9 a las 23:40 que sigue abierta a las 00:10 del 10. */
    const mundo = async () => {
      const empresa = await d.empresa();
      const { milanesa } = await d.milanesaConStock(empresa, { nalga: "10000", huevos: "20" });
      const cajaDelNueve = await d.cajaAbierta(d.aLas(empresa, "2026-11-10T02:40:00Z"));
      const pasadaLaMedianoche = d.aLas(empresa, "2026-11-10T03:10:00Z");
      return { empresa, milanesa, cajaDelNueve, pasadaLaMedianoche };
    };

    it("CUANDO cobro a las 00:10 con la caja del 9 todavía abierta ENTONCES la venta cobrada queda en el 9, y la cuenta cerrada sin cobrar en el 10", async () => {
      const { empresa, milanesa, cajaDelNueve, pasadaLaMedianoche } = await mundo();
      const pedido = d.pedidoDeMostrador(pasadaLaMedianoche, cajaDelNueve, {
        producto: milanesa,
        cantidad: "1",
        total: "2000.00",
      });

      const cobrada = valorDe(await d.venderYCobrar(pasadaLaMedianoche, pedido));
      const sinCobrar = await d.venderYCerrar(pasadaLaMedianoche, [
        { producto: milanesa, cantidad: "1" },
      ]);
      const emitida = valorDe(await sinCobrar.cerrar());

      expect(cobrada.fechaNegocio).toBe("2026-11-09");
      expect(await d.diaDeLaSalida(pedido.ejemplarId)).toEqual(["2026-11-09"]);
      expect(emitida.fechaNegocio).toBe("2026-11-10");
      expect(await d.ticketsDelDia(empresa, "2026-11-09")).toEqual([cobrada.ticketId]);
      expect(await d.ticketsDelDia(empresa, "2026-11-10")).toEqual([emitida.ticketId]);
    });
  },
);
