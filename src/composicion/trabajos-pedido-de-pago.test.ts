import { afterEach, describe, expect, it, vi } from "vitest";
import type { ManejadorDeTrabajo, TrabajoTomado } from "../puertos/cola-de-trabajos";
import type { Conexiones } from "./conexiones";
import { armarTrabajos } from "./trabajos";

const capturado = vi.hoisted(() => ({
  manejadores: new Map<string, unknown>(),
  dependencias: [] as unknown[],
}));

vi.mock("../adaptadores/trabajos/procesador", () => ({
  crearProcesadorDeTrabajos: (d: { manejadores: Map<string, unknown> }) => {
    capturado.manejadores = d.manejadores;
    return {};
  },
}));
// Parcial: la composición también arma el libro de proveedores, que usa las constantes reales de compras.
vi.mock("../modulos/compras/publico", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  crearManejadorDeEnviarPedidoDePago: (d: unknown) => {
    capturado.dependencias.push(d);
    return () => Promise.resolve({ tipo: "HECHO" });
  },
}));

const AHORA = new Date("2026-12-22T12:00:00.000Z");

/** El manejador del pedido de pago tal como lo arma la composición, con las conexiones que se le den. */
function manejadorCon(dominioDeRespuestas?: () => string): ManejadorDeTrabajo {
  const conexiones = {
    transaccionesDeTrabajos: () => ({}),
    transaccionesDeApp: () => ({}),
    correo: () => ({}),
  } as unknown as Conexiones;
  armarTrabajos(
    conexiones,
    dominioDeRespuestas === undefined ? {} : { dominioDeRespuestas },
  ).procesador();
  return capturado.manejadores.get("enviar_pedido_de_pago") as ManejadorDeTrabajo;
}

describe("el trabajo del pedido de pago en la composición (DEC-COM-199)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("sin la recepción de respuestas configurada no se arma: el trabajo falla (y se reintenta) sin enviar", () => {
    vi.stubEnv("PEDERNAL_RESEND_WEBHOOK_SECRET", "");
    vi.stubEnv("PEDERNAL_DOMINIO_DE_RESPUESTAS", "");
    vi.stubEnv("PEDERNAL_RESEND_API_KEY", "");
    const manejador = manejadorCon();
    expect(() => manejador({} as TrabajoTomado, AHORA)).toThrow(
      "el entorno del servidor no está bien configurado",
    );
    expect(capturado.dependencias).toHaveLength(0);
  });

  it("con ella, el correo sale con el dominio configurado como dirección de respuesta", async () => {
    const manejador = manejadorCon(() => "respuestas.ejemplo.test");
    expect(await manejador({} as TrabajoTomado, AHORA)).toEqual({ tipo: "HECHO" });
    expect(capturado.dependencias).toEqual([
      expect.objectContaining({ dominioDeRespuestas: "respuestas.ejemplo.test" }),
    ]);
  });
});
