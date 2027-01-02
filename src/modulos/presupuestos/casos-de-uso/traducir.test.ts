import { describe, expect, it } from "vitest";
import { err, ok } from "../../../primitivas/resultado/resultado";
import { traducirReemplazo } from "./traducir";

const unicidad = (restriccion: string) => ({ tipo: "Unicidad", restriccion }) as const;

describe("traducirReemplazo", () => {
  it("un segundo reemplazo frenado por la base es ESTADO_NO_LO_PERMITE", () => {
    expect(traducirReemplazo(err(unicidad("presupuesto_reemplaza_uk")))).toEqual(
      err("ESTADO_NO_LO_PERMITE"),
    );
  });

  it("cualquier otra unicidad y el éxito pasan como vienen", () => {
    const otra = err(unicidad("presupuesto_numero_uk"));
    expect(traducirReemplazo(otra)).toBe(otra);
    const bien = ok(1);
    expect(traducirReemplazo(bien)).toBe(bien);
  });
});
