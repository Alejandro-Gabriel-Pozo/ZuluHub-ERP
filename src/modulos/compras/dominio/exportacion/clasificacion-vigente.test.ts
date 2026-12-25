import { describe, expect, it } from "vitest";
import { nodoVigenteAlDia } from "./clasificacion-vigente";

const desde = (instante: string, nodo: string) => ({ vigenteDesde: new Date(instante), nodo });

describe("la clasificación vigente al final del día de Argentina", () => {
  // En UTC el cambio de las 23:30 del 31/12 ya es del 01/01: el corte es el día de Argentina.
  const historial = [
    desde("2026-12-01T15:00:00Z", "Almacén"),
    desde("2026-12-31T23:30:00-03:00", "Bebidas"),
    desde("2027-01-01T00:30:00-03:00", "Limpieza"),
  ];

  it("lo que cambió a las 23:30 cuenta para ese día; lo de las 00:30 siguientes, no", () => {
    expect(nodoVigenteAlDia(historial, "2026-12-30")).toBe("Almacén");
    expect(nodoVigenteAlDia(historial, "2026-12-31")).toBe("Bebidas");
    expect(nodoVigenteAlDia(historial, "2027-01-01")).toBe("Limpieza");
  });

  it("el último milisegundo del día entra y la medianoche siguiente no; sin clasificación, nada", () => {
    expect(nodoVigenteAlDia([desde("2026-12-31T23:59:59.999-03:00", "Fin")], "2026-12-31")).toBe(
      "Fin",
    );
    expect(
      nodoVigenteAlDia([desde("2027-01-01T00:00:00-03:00", "Nuevo")], "2026-12-31"),
    ).toBeUndefined();
    expect(nodoVigenteAlDia([], "2026-12-31")).toBeUndefined();
  });
});
