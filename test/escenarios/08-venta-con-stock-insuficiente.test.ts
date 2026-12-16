import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { valorDe } from "../integracion/ventas-apoyo";
import { ESCENARIOS } from "./catalogo";
import { armarElDado, type ElDado } from "./dado";

/**
 * SITUACIÓN REAL (Hoteles del Neuquén, restaurante del hotel): un sábado a la noche se acaba la nalga y la mesa pide 2 milanesas (400 g) cuando quedan 300 g y 1 huevo. Qué pasa depende
 * de la política de la empresa para el stock negativo: en AVISAR el cierre se frena sin escribir nada hasta que alguien confirma, y la confirmación deja la excepción auditada con quién y
 * cuándo; en PERMITIR la venta pasa y el stock queda en negativo. Repetir el cierre confirmado no descuenta dos veces.
 *
 * FUENTE: control de existencia negativa en la venta (DEC-STK-011 y DEC-STK-015; `test/integracion/ventas-stock.test.ts`, «con el control en AVISAR…»); explosión de lo vendido (E5 §3.3).
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000, hookTimeout: 300_000 });

describe.skipIf(base === null)(ESCENARIOS.VENTA_CON_STOCK_INSUFICIENTE.titulo, () => {
  let d: ElDado;
  beforeAll(async () => {
    if (base === null) return;
    d = await armarElDado(base);
  });
  afterAll(async () => {
    if (base !== null) await d.cerrar();
  });

  /** DADO una empresa con 300 g de nalga y 1 huevo, y una cuenta con 2 milanesas napolitanas por cerrar. */
  const mundo = async (politica: "PERMITIR" | "AVISAR") => {
    const empresa = await d.empresa();
    const { nalga, huevo, milanesa } = await d.milanesaConStock(empresa, {
      nalga: "300",
      huevos: "1",
    });
    await d.fijarPoliticaDeStockNegativo(empresa, politica);
    const venta = await d.venderYCerrar(empresa, [{ producto: milanesa, cantidad: "2" }]);
    return { empresa, nalga, huevo, venta };
  };

  it("CON LA POLÍTICA AVISAR, CUANDO cierro sin confirmar ENTONCES se frena, no se escribe nada y la cuenta sigue abierta", async () => {
    const { empresa, nalga, huevo, venta } = await mundo("AVISAR");
    const antes = await d.lasEscrituras(empresa);

    const r = await venta.cerrar();

    expect(r).toMatchObject({ ok: false, error: { error: "EXISTENCIA_NEGATIVA_SIN_CONFIRMAR" } });
    expect(await d.lasEscrituras(empresa)).toEqual(antes);
    expect(await d.existencia(empresa, nalga.articulo)).toBe("300.0000");
    expect(await d.existencia(empresa, huevo.articulo)).toBe("1.0000");
  });

  it("CON LA POLÍTICA AVISAR, CUANDO confirmo ENTONCES pasa, el stock queda en negativo y cada artículo en negativo deja su excepción con quién y cuándo; repetir no descuenta ni audita dos veces", async () => {
    const { empresa, nalga, huevo, venta } = await mundo("AVISAR");

    const cerrada = valorDe(await venta.cerrar({ confirmaciones: ["EXISTENCIA_NEGATIVA"] }));
    const repetida = valorDe(await venta.cerrar({ confirmaciones: ["EXISTENCIA_NEGATIVA"] }));

    expect(cerrada.yaEstabaCerrada).toBe(false);
    expect(repetida).toMatchObject({ ticketId: cerrada.ticketId, yaEstabaCerrada: true });
    expect(await d.existencia(empresa, nalga.articulo)).toBe("-100.0000");
    expect(await d.existencia(empresa, huevo.articulo)).toBe("-1.0000");
    expect(await d.movimientosDeSalida(venta.ejemplarId)).toBe(1);
    // Una excepción auditada POR CADA artículo que queda en negativo (nalga y huevo: `movimiento-en-tx.ts`, un registro por renglón): 2, y repetir la confirmación no suma otras.
    const excepciones = await d.quienYCuando(empresa, "CONTROL_EXCEPCION");
    expect(excepciones).toHaveLength(2);
    for (const excepcion of excepciones) {
      expect(excepcion.actor_persona_id).toBe(empresa.e.gerente.personaId);
      expect(excepcion.creado_en).toBeInstanceOf(Date);
    }
  });

  it("CON LA POLÍTICA PERMITIR, CUANDO cierro sin confirmar ENTONCES la venta pasa y el stock queda en negativo", async () => {
    const { empresa, nalga, huevo, venta } = await mundo("PERMITIR");

    valorDe(await venta.cerrar());

    expect(await d.existencia(empresa, nalga.articulo)).toBe("-100.0000");
    expect(await d.existencia(empresa, huevo.articulo)).toBe("-1.0000");
    expect(await d.movimientosDeSalida(venta.ejemplarId)).toBe(1);
  });
});
