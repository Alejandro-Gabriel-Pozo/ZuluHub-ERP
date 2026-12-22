import { describe, expect, it } from "vitest";
import {
  conjuntoSeOfreceEnLaCarta,
  type LugarDelConjunto,
  type PlatoVisibleEnLaCarta,
} from "./conjunto-en-la-carta";

const plato = (productoId: string, seccionId = "s1"): PlatoVisibleEnLaCarta => ({
  productoId,
  seccionId,
});
const fijo = (productoId: string): LugarDelConjunto => ({ tipo: "FIJO", productoId });
const elegir = (seccionId: string, candidatos: readonly string[] = []): LugarDelConjunto => ({
  tipo: "ELECCION_EN_SECCION",
  seccionId,
  candidatos,
});

describe("cuándo una promoción prendida se ofrece en la carta (regla d)", () => {
  it.each([
    ["sin lugares: no se ofrece (cierra ante la duda)", [], [plato("a")], false],
    ["un lugar fijo con su plato visible: se ofrece", [fijo("a")], [plato("a")], true],
    ["un lugar fijo con su plato oculto o fuera de la carta: no se ofrece", [fijo("a")], [], false],
    [
      "dos lugares fijos y uno de los platos no está: no se ofrece",
      [fijo("a"), fijo("b")],
      [plato("a")],
      false,
    ],
    [
      "dos lugares fijos y están los dos: se ofrece",
      [fijo("a"), fijo("b")],
      [plato("a"), plato("b")],
      true,
    ],
    [
      "un lugar a elegir sin lista: basta UN plato visible de su sección",
      [elegir("s1")],
      [plato("x", "s1"), plato("y", "s2")],
      true,
    ],
    [
      "un lugar a elegir sin lista y la sección sin platos visibles: no se ofrece",
      [elegir("s1")],
      [plato("y", "s2")],
      false,
    ],
    [
      "un lugar a elegir con lista: basta UN plato de la lista visible",
      [elegir("s1", ["a", "b"])],
      [plato("b"), plato("z")],
      true,
    ],
    [
      "un lugar a elegir con lista: un plato visible de la sección que NO está en la lista no cuenta",
      [elegir("s1", ["a", "b"])],
      [plato("z")],
      false,
    ],
    [
      "uno fijo visible y uno a elegir sin nada visible: no se ofrece",
      [fijo("a"), elegir("s2")],
      [plato("a", "s1")],
      false,
    ],
  ] as const)("%s", (_nombre, lugares, visibles, esperado) => {
    expect(conjuntoSeOfreceEnLaCarta(lugares, visibles)).toBe(esperado);
  });
});
