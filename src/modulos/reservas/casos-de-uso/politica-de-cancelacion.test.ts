import { describe, expect, it, vi } from "vitest";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok } from "../../../primitivas/resultado/resultado";
import type { DependenciasDeReservas } from "./contrato";
import { armarCargarPoliticaDeCancelacion } from "./politica-de-cancelacion";

/** Las carreras al cargar la política: la transacción que perdió no escribió nada y se repite. Previene: que de dos cargas a la vez una le dé error a quien la hizo. */
const ENTRADA = {
  id: "0b9f6a1e-2c3d-4e5f-8a7b-9c0d1e2f3a4b",
  sucursalId: "1b9f6a1e-2c3d-4e5f-8a7b-9c0d1e2f3a4b",
  tramos: [{ horasAntes: 0, porcentajeQueSeDevuelve: 50, destinoDeLoNoDevuelto: "RETENCION" }],
  anteriorId: null,
} as const;
const choque = (restriccion: string) => err({ tipo: "Unicidad", restriccion } as const);
const entro = ok({ politicaId: ENTRADA.id, yaEstaba: false });

const cargar = async (...respuestas: unknown[]) => {
  const ejecutar = vi.fn();
  for (const r of respuestas) ejecutar.mockResolvedValueOnce(r);
  ejecutar.mockResolvedValue(respuestas.at(-1));
  const d = { transacciones: { ejecutar }, reglas: {} } as unknown as DependenciasDeReservas;
  const hecho = await armarCargarPoliticaDeCancelacion(d)({} as ContextoOperativo, ENTRADA);
  return { hecho, veces: ejecutar.mock.calls.length };
};

describe("cargar la política de cancelación: carreras", () => {
  it.each(["politica_de_cancelacion_momento_uk", "politica_de_cancelacion_pkey"])(
    "si pierde por %s, se repite y entra",
    async (restriccion) => {
      expect(await cargar(choque(restriccion), entro)).toEqual({ hecho: entro, veces: 2 });
    },
  );

  it("no repite para siempre", async () => {
    const siempre = choque("politica_de_cancelacion_momento_uk");
    expect(await cargar(siempre)).toEqual({ hecho: siempre, veces: 4 });
  });

  it("otro choque no se repite", async () => {
    const otro = choque("otra_uk");
    expect(await cargar(otro)).toEqual({ hecho: otro, veces: 1 });
  });
});
