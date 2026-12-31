import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { CATALOGO_DE_CONTROLES } from "../../../capacidades/controles/catalogo";
import { TIPO_DE_CADA_CONTROL } from "./lecturas-para-revisar";

/** Previene: un control nuevo cuyas excepciones no aparezcan en «Para revisar» sin que nadie lo note. */
describe("los controles y «Para revisar»", () => {
  it("cada control del catálogo tiene su tipo", () => {
    expect(Object.keys(TIPO_DE_CADA_CONTROL)).toEqual(
      expect.arrayContaining(Object.keys(CATALOGO_DE_CONTROLES)),
    );
  });
});

/** Previene: que la lista, el índice y la base que valida la marca hablen de acciones distintas (una se ve y no se puede marcar, o queda sin índice). */
describe("las acciones que son excepciones", () => {
  const listas = (ruta: string): string[] =>
    [...readFileSync(ruta, "utf8").matchAll(/accion (?:in|IN) \(([^)]*)\)/g)].map((m) =>
      [...(m[1] ?? "").matchAll(/'([^']+)'/g)]
        .map((a) => a[1])
        .sort()
        .join(),
    );

  it("son las mismas en la consulta, el disparador y el índice de 0274", () => {
    const consulta = listas("src/modulos/revision/persistencia/lecturas-para-revisar.ts");
    const migracion = listas("migraciones/0274_revision_de_excepciones.sql");
    expect(consulta).toHaveLength(1);
    expect(migracion).toHaveLength(2);
    expect(new Set([...consulta, ...migracion]).size).toBe(1);
  });
});
