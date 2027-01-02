import { describe, expect, it } from "vitest";
import { elegiblesDeLugar, type CandidatoDeLugar } from "./conjuntos";
import { productoId, seccionDeCartaId } from "./identificadores";

/** Un servicio (0426) no se elige en una promoción: ni por su sección entera ni por una lista. */
const SECCION = seccionDeCartaId("s1");
const candidato = (id: string, esServicio: boolean): CandidatoDeLugar => ({
  productoId: productoId(id),
  esConjunto: false,
  esServicio,
  activo: true,
  seVende: true,
  seccionDeCartaId: SECCION,
  medidasConPrecio: [],
  tieneMedidas: false,
  conPrecioVigente: true,
  oculto: false,
});
const platos = ["milanesa", "corte"].map((id) => ({
  productoId: productoId(id),
  varianteOpcionId: null,
  opcionIds: [],
  medidas: [],
}));
const candidatos = [candidato("milanesa", false), candidato("corte", true)];

describe("elegibles de un lugar con un servicio", () => {
  it.each([
    ["la sección entera", []],
    ["una lista que lo nombra", platos],
  ])("%s no lo ofrece", (_caso, lista) => {
    expect(elegiblesDeLugar(SECCION, lista, candidatos).map((e) => e.productoId)).toEqual([
      "milanesa",
    ]);
  });
});
