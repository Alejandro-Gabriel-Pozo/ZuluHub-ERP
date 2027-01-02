import { describe, expect, it } from "vitest";
import { porcentajeDeComisionDesdeTexto } from "./porcentaje-de-comision";

describe("el porcentaje de una agencia", () => {
  it("acepta de 0 a 100 con hasta dos decimales y lo deja en la forma guardada", () => {
    expect(
      ["0", "7", "10.5", "12.25", "100", "100.00", "007"].map(porcentajeDeComisionDesdeTexto),
    ).toEqual(["0.00", "7.00", "10.50", "12.25", "100.00", "100.00", null]);
  });

  it("no acepta nada más", () => {
    for (const malo of [
      "",
      "-1",
      "100.01",
      "101",
      "10,5",
      "1.234",
      " 10",
      "10%",
      "1e1",
      10,
      null,
    ]) {
      expect(porcentajeDeComisionDesdeTexto(malo)).toBeNull();
    }
  });
});
