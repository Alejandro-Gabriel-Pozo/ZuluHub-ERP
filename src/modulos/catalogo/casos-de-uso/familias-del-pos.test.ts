import { describe, expect, it } from "vitest";
import { soltarLasFamiliasSinGrupo } from "./familias-del-pos";

/**
 * FAM-3: la regla de servidor «una familia es un grupo solo con dos o más productos que se ofrecen; un miembro sin precio queda fuera de la fila; el que queda solo sale suelto».
 */
const F = { id: "f1", nombre: "Gaseosas", mayorPrecioPrimero: false };
const G = { id: "f2", nombre: "Cafés", mayorPrecioPrimero: false };
const prod = (
  id: string,
  familia: typeof F | null,
  nombreEnLaFamilia: string | null,
  tipo: "BASE" | "SIN_PRECIO" | "SEGUN_MEDIDA" = "BASE",
) => ({
  id,
  precio: { tipo },
  familia,
  nombreEnLaFamilia,
  posicionEnLaFamilia: familia === null ? null : 1,
});

describe("soltarLasFamiliasSinGrupo", () => {
  it("con dos o más productos que se ofrecen la familia se mantiene, con el nombre corto de cada uno", () => {
    const lista = [prod("a", F, "Zero"), prod("b", F, null), prod("c", null, null)];
    expect(soltarLasFamiliasSinGrupo(lista)).toEqual(lista);
  });

  it("un producto solo en su familia sale suelto con su nombre completo (sin familia ni nombre corto)", () => {
    expect(soltarLasFamiliasSinGrupo([prod("a", F, "Zero"), prod("c", null, null)])).toEqual([
      prod("a", null, null),
      prod("c", null, null),
    ]);
  });

  it("un miembro sin precio queda fuera de la fila y, si con eso queda uno solo, ese sale suelto", () => {
    expect(
      soltarLasFamiliasSinGrupo([prod("a", F, "Zero"), prod("b", F, "Pomelo", "SIN_PRECIO")]),
    ).toEqual([prod("a", null, null), prod("b", null, null, "SIN_PRECIO")]);
  });

  it("un miembro sin precio no cuenta para llegar a dos, pero con otros dos que sí se ofrecen queda afuera solo él", () => {
    const r = soltarLasFamiliasSinGrupo([
      prod("a", F, "Zero"),
      prod("b", F, null),
      prod("x", F, "Sin precio", "SIN_PRECIO"),
    ]);
    expect(r.map((p) => [p.id, p.familia?.id ?? null])).toEqual([
      ["a", "f1"],
      ["b", "f1"],
      ["x", null],
    ]);
  });

  it("cada familia se cuenta por separado y un producto con medidas cuenta como uno que se ofrece", () => {
    const r = soltarLasFamiliasSinGrupo([
      prod("a", F, "Zero"),
      prod("b", F, null, "SEGUN_MEDIDA"),
      prod("c", G, "Cortado"),
    ]);
    expect(r.map((p) => [p.id, p.familia?.id ?? null])).toEqual([
      ["a", "f1"],
      ["b", "f1"],
      ["c", null],
    ]);
  });

  it("sin productos o sin familias no hace nada y no cambia el orden", () => {
    expect(soltarLasFamiliasSinGrupo([])).toEqual([]);
    const sueltos = [prod("z", null, null), prod("a", null, null)];
    expect(soltarLasFamiliasSinGrupo(sueltos)).toEqual(sueltos);
  });
});
