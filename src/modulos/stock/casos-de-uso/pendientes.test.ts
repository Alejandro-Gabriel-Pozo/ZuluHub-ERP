import { describe, expect, it } from "vitest";
import { err, ok } from "../../../primitivas/resultado/resultado";
import { traducirResolucion } from "./pendientes";

/** El segundo que resuelve a la vez nunca ve el error crudo de la base (DEC-STK-030). */
const unicidad = (restriccion: string) =>
  err({ tipo: "Unicidad", restriccion } as unknown as "PENDIENTE_YA_RESUELTO");

describe("traducirResolucion", () => {
  it("el choque con el índice de resueltos sale como «ya estaba resuelto»", () => {
    expect(traducirResolucion(unicidad("auditoria_empresa_sin_descontar_resuelto_uk"))).toEqual(
      err("PENDIENTE_YA_RESUELTO"),
    );
  });

  it("otra cosa pasa como llega", () => {
    expect(traducirResolucion(ok(1))).toEqual(ok(1));
    const otra = unicidad("otra_uk");
    expect(traducirResolucion(otra)).toEqual(otra);
  });
});
