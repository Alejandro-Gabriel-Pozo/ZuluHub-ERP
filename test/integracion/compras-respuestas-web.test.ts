import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { listarLasRespuestasDePedidos } from "../../src/composicion/respuestas-de-pedidos-web";
import { montarCompras, type MontajeDeCompras } from "./compras-casos-apoyo";

/** «Respuestas a los pedidos de pago» por la composición web, con una base real: el empleado no las ve (genérico de permiso) y el gerente de una empresa sin respuestas ve la lista vacía. El contenido y el aislamiento los prueba `compras-respuestas-de-pedidos`. */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

describe.skipIf(base === null)("respuestas de pedidos: composición web", () => {
  let c: MontajeDeCompras;
  beforeAll(async () => {
    if (base !== null) c = await montarCompras(base);
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  it("el gerente la lee (vacía) y el empleado recibe el rechazo", async () => {
    const e = await c.escenario();
    const d = {
      consultas: () => c.consultas,
      casosDeUso: () => c.casos,
      respuesta: { registrar: () => undefined },
    };
    expect(await listarLasRespuestasDePedidos(d, e.gerente)).toEqual({ ok: true, dato: [] });
    expect(await listarLasRespuestasDePedidos(d, e.operador)).toMatchObject({
      ok: false,
      error: { codigo: "SIN_PERMISO" },
    });
  });
});
