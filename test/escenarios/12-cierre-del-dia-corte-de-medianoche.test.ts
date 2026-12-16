import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { valorDe } from "../integracion/ventas-apoyo";
import { ESCENARIOS } from "./catalogo";
import { armarElDado, type ElDado } from "./dado";

/**
 * SITUACIÓN REAL (Hoteles del Neuquén, restaurante del hotel, corte de día de la caja a las 00:00 hora Argentina, UTC−3): una mesa paga a las 23:50 del 9 de noviembre y otra a las 00:10 del
 * 10. En UTC las dos caen el 10 (02:50Z y 03:10Z): cada venta tiene que quedar en SU día de Argentina, en el ticket, en la caja y en la salida de stock. Cada turno tiene su caja abierta
 * a su hora (la del 9 a las 23:40, la del 10 a las 00:05); la lista de tickets de cada día trae solo los suyos.
 *
 * FUENTE: la fecha de negocio sale de la hora de corte y la zona (`src/primitivas/tiempo/fecha-de-negocio.ts`; `caja-fecha-de-negocio.test.ts`), venderYCobrar toma la jornada de la sesión de
 * caja y cerrarCuenta sin cobro la del reloj (P17 de `ventas-cobro.test.ts`, 02:50Z y 03:30Z) y cerrarCuenta por jornada (`ventas-casos-de-uso.test.ts`, «cincoCincuentaYNueve»).
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000, hookTimeout: 300_000 });

describe.skipIf(base === null)(ESCENARIOS.CIERRE_DEL_DIA_CORTE_DE_MEDIANOCHE.titulo, () => {
  let d: ElDado;
  beforeAll(async () => {
    if (base === null) return;
    d = await armarElDado(base);
  });
  afterAll(async () => {
    if (base !== null) await d.cerrar();
  });

  const NOCHE_DEL_9_A_LAS_2340 = "2026-11-10T02:40:00Z";
  const NOCHE_DEL_9_A_LAS_2350 = "2026-11-10T02:50:00Z";
  const MADRUGADA_DEL_10_A_LAS_0005 = "2026-11-10T03:05:00Z";
  const MADRUGADA_DEL_10_A_LAS_0010 = "2026-11-10T03:10:00Z";

  /** DADO una empresa con stock de milanesas y dos turnos con su caja abierta: el de la noche del 9 y el de la madrugada del 10. */
  const mundo = async () => {
    const empresa = await d.empresa();
    const { nalga, milanesa } = await d.milanesaConStock(empresa, {
      nalga: "10000",
      huevos: "20",
    });
    const turnoDelNueve = d.aLas(empresa, NOCHE_DEL_9_A_LAS_2350);
    const turnoDelDiez = d.aLas(empresa, MADRUGADA_DEL_10_A_LAS_0010);
    const cajaDelNueve = await d.cajaAbierta(d.aLas(empresa, NOCHE_DEL_9_A_LAS_2340));
    const cajaDelDiez = await d.cajaAbierta(d.aLas(empresa, MADRUGADA_DEL_10_A_LAS_0005));
    return { empresa, nalga, milanesa, turnoDelNueve, turnoDelDiez, cajaDelNueve, cajaDelDiez };
  };

  it("CUANDO se vende y se cobra a las 23:50 y a las 00:10 ENTONCES cada venta queda en su día, en el ticket, en la caja y en el stock", async () => {
    const m_ = await mundo();
    const alas2350 = d.pedidoDeMostrador(m_.turnoDelNueve, m_.cajaDelNueve, {
      producto: m_.milanesa,
      cantidad: "1",
      total: "2000.00",
    });
    const alas0010 = d.pedidoDeMostrador(m_.turnoDelDiez, m_.cajaDelDiez, {
      producto: m_.milanesa,
      cantidad: "2",
      total: "4000.00",
    });

    const ventaDelNueve = valorDe(await d.venderYCobrar(m_.turnoDelNueve, alas2350));
    const ventaDelDiez = valorDe(await d.venderYCobrar(m_.turnoDelDiez, alas0010));

    expect(m_.cajaDelNueve.fechaDeNegocio).toBe("2026-11-09");
    expect(m_.cajaDelDiez.fechaDeNegocio).toBe("2026-11-10");
    expect(ventaDelNueve.fechaNegocio).toBe("2026-11-09");
    expect(ventaDelDiez.fechaNegocio).toBe("2026-11-10");
    expect(await d.diaDeLaSalida(alas2350.ejemplarId)).toEqual(["2026-11-09"]);
    expect(await d.diaDeLaSalida(alas0010.ejemplarId)).toEqual(["2026-11-10"]);
    expect(await d.cobradoPorMedio(m_.cajaDelNueve)).toEqual({ EFECTIVO: "2000.00" });
    expect(await d.cobradoPorMedio(m_.cajaDelDiez)).toEqual({ EFECTIVO: "4000.00" });
    expect(await d.ticketsDelDia(m_.empresa, "2026-11-09")).toEqual([ventaDelNueve.ticketId]);
    expect(await d.ticketsDelDia(m_.empresa, "2026-11-10")).toEqual([ventaDelDiez.ticketId]);
    expect(await d.existencia(m_.empresa, m_.nalga.articulo)).toBe("9400.0000");
  });

  it("CUANDO se cierra la cuenta sin cobrar a las 23:50 y a las 00:10 ENTONCES cada ticket queda en el día del reloj de Argentina, no en el de UTC", async () => {
    const m_ = await mundo();
    const noche = await d.venderYCerrar(m_.turnoDelNueve, [
      { producto: m_.milanesa, cantidad: "1" },
    ]);
    const madrugada = await d.venderYCerrar(m_.turnoDelDiez, [
      { producto: m_.milanesa, cantidad: "1" },
    ]);

    const delNueve = valorDe(await noche.cerrar());
    const delDiez = valorDe(await madrugada.cerrar());

    expect(delNueve.fechaNegocio).toBe("2026-11-09");
    expect(delDiez.fechaNegocio).toBe("2026-11-10");
    expect(await d.ticketsDelDia(m_.empresa, "2026-11-09")).toEqual([delNueve.ticketId]);
    expect(await d.ticketsDelDia(m_.empresa, "2026-11-10")).toEqual([delDiez.ticketId]);
  });
});
