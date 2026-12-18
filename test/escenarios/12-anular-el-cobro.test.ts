import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { valorDe } from "../integracion/ventas-apoyo";
import { ESCENARIOS } from "./catalogo";
import { armarElDado, type ElDado } from "./dado";

/**
 * SITUACIÓN REAL (Hoteles del Neuquén, restaurante del hotel): se cobraron 2 milanesas ($3000 en efectivo y $1000 con tarjeta) y el cajero se equivocó de mesa: anula el ticket cobrado.
 * La caja devuelve cada medio por su importe (contraasiento: el esperado vuelve a cero), el stock se repone entero una sola vez y quedan registrados quién y cuándo. Anular de nuevo
 * (doble clic o reintento) no devuelve nada más.
 *
 * FUENTE: anular un ticket cobrado devuelve el dinero en la misma operación (VFCP-9, DEC-VEN-100; `ventas-anular-cobrado.test.ts`) y la reversión de la salida de stock por espejo
 * (`ventas-stock.test.ts`, «anular el ticket devuelve la salida entera»).
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000, hookTimeout: 300_000 });

describe.skipIf(base === null)(ESCENARIOS.ANULAR_EL_COBRO.titulo, () => {
  let d: ElDado;
  beforeAll(async () => {
    if (base === null) return;
    d = await armarElDado(base);
  });
  afterAll(async () => {
    if (base !== null) await d.cerrar();
  });

  /** DADO 2 milanesas cobradas con efectivo y tarjeta en una caja abierta, con el stock ya descontado. */
  const mundo = async () => {
    const empresa = await d.empresa();
    const { nalga, huevo, milanesa } = await d.milanesaConStock(empresa, {
      nalga: "10000",
      huevos: "20",
    });
    const caja = await d.cajaAbierta(empresa);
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
    return { empresa, nalga, huevo, caja, pedido, venta };
  };

  it("CUANDO anulo el ticket cobrado ENTONCES la caja devuelve cada medio, el stock vuelve entero y queda quién y cuándo", async () => {
    const { empresa, nalga, huevo, caja, pedido, venta } = await mundo();
    expect(await d.esperadoDeLaCaja(caja)).toBe("4000.00");
    const anular = d.anulacion(
      empresa,
      { ticketId: venta.ticketId, ejemplarId: pedido.ejemplarId },
      caja,
    );

    const r = valorDe(await anular());

    expect(r).toMatchObject({ estado: "ANULADO", yaExistia: false });
    expect(await d.devueltoPorMedio(venta.ticketId)).toEqual({
      EFECTIVO: "3000.00",
      TARJETA_DEBITO: "1000.00",
    });
    expect(await d.esperadoDeLaCaja(caja)).toBe("0.00");
    expect(await d.movimientosDeAnulacion(pedido.ejemplarId)).toBe(1);
    expect(await d.existencia(empresa, nalga.articulo)).toBe("10000.0000");
    expect(await d.existencia(empresa, huevo.articulo)).toBe("20.0000");
    const quien = empresa.e.gerente.personaId;
    expect(await d.quienMovioElStock(pedido.ejemplarId, "ANULACION")).toEqual([quien]);
    const anulaciones = await d.quienYCuando(empresa, "TICKET_ANULADO");
    expect(anulaciones).toHaveLength(1);
    expect(anulaciones[0]?.actor_persona_id).toBe(quien);
    expect(anulaciones[0]?.creado_en).toBeInstanceOf(Date);
  });

  it("CUANDO anulo dos veces el mismo ticket ENTONCES se devuelve una sola vez, en la caja y en el stock", async () => {
    const { empresa, nalga, caja, pedido, venta } = await mundo();
    const anular = d.anulacion(
      empresa,
      { ticketId: venta.ticketId, ejemplarId: pedido.ejemplarId },
      caja,
    );
    valorDe(await anular());

    const repetida = valorDe(await anular());

    expect(repetida.yaExistia).toBe(true);
    expect(await d.devueltoPorMedio(venta.ticketId)).toEqual({
      EFECTIVO: "3000.00",
      TARJETA_DEBITO: "1000.00",
    });
    expect(await d.esperadoDeLaCaja(caja)).toBe("0.00");
    expect(await d.movimientosDeAnulacion(pedido.ejemplarId)).toBe(1);
    expect(await d.existencia(empresa, nalga.articulo)).toBe("10000.0000");
  });
});
