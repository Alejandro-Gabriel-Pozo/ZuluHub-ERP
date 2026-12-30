import { describe, expect, it, vi } from "vitest";
import type { ContextoOperativo } from "../contexto/contexto";
import { err, ok } from "../primitivas/resultado/resultado";
import {
  totalCargadoAHabitaciones,
  type DependenciasDeCargadoAHabitaciones,
} from "./cargado-a-habitaciones-web";

/** «Cargado a habitaciones» del cierre. Previene: sumar tickets anulados, cobrados o sin habitación, redondear con `number` y mostrar un total cuando la lectura falló. */
const ENTRADA = { sucursalId: "s", fechaDeNegocio: "2026-12-25" };
const ticket = (estado: string, cargado: string | null, totalVigente: string) => ({
  estado,
  cargadoAEstadiaId: cargado,
  totalVigente,
});
const con = (resultado: unknown) =>
  ({
    consultas: () => ({
      ticketsDeLaJornada: vi.fn(() => Promise.resolve(resultado)),
    }),
  }) as unknown as DependenciasDeCargadoAHabitaciones;

describe("cargado a habitaciones", () => {
  it("suma solo los vigentes cargados a una habitación, exacto", async () => {
    const tickets = [
      ticket("EMITIDO", "e1", "0.10"),
      ticket("EMITIDO", "e2", "0.20"),
      ticket("ANULADO", "e1", "500.00"),
      ticket("EMITIDO", null, "900.00"),
      ticket("COBRADO", null, "700.00"),
    ];
    expect(
      await totalCargadoAHabitaciones(con(ok(tickets)), {} as ContextoOperativo, ENTRADA),
    ).toEqual({ moneda: "ARS", monto: "0.30" });
  });

  it("sin nada cargado o sin poder leer, no hay línea", async () => {
    for (const r of [ok([]), err("SIN_PERMISO")]) {
      expect(await totalCargadoAHabitaciones(con(r), {} as ContextoOperativo, ENTRADA)).toBeNull();
    }
  });
});
