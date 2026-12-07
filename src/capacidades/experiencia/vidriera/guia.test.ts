import { describe, expect, it } from "vitest";
import type { ProductoPublicado } from "../../../puertos/vidriera-publica";
import { guiaDeLaCarta } from "./guia";

type Grupo = ProductoPublicado["obligatorios"][number];
const op = (nombre: string, descripcion?: string) => ({
  nombre,
  recargo: "0",
  ...(descripcion === undefined ? {} : { descripcion }),
});
/** Un grupo MARCADO «aparece en la guía» (el criterio de la guía es la marca del grupo, no la descripción de sus opciones). */
const grupo = (titulo: string, ...opciones: Grupo["opciones"][number][]): Grupo => ({
  titulo,
  enGuia: true,
  opciones,
});
/** Un grupo SIN la marca: nace así (todo nace cerrado). */
const sinMarca = (titulo: string, ...opciones: Grupo["opciones"][number][]): Grupo => ({
  titulo,
  opciones,
});
const plato = (obligatorios: Grupo[], adicionales: Grupo[] = []) =>
  ({ obligatorios, adicionales }) as unknown as ProductoPublicado;

describe("guiaDeLaCarta", () => {
  it("sin ninguna descripción no hay guía, ni con grupos marcados", () => {
    expect(guiaDeLaCarta([plato([grupo("Salsas", op("Rosa"))])])).toEqual({ grupos: [] });
    expect(guiaDeLaCarta([])).toEqual({ grupos: [] });
  });

  it("solo entran las opciones con descripción, agrupadas por título y en orden es-AR", () => {
    const guia = guiaDeLaCarta([
      plato(
        [grupo("Salsas", op("Rosa", "Tomate y crema"), op("Bolognesa"), op("Ñoqui", "Papa"))],
        [grupo("Guarniciones", op("Papas", "Fritas"), op("Álamo", "Verde"))],
      ),
    ]);
    expect(guia.grupos.map((g) => g.titulo)).toEqual(["Guarniciones", "Salsas"]);
    expect(guia.grupos[0]?.opciones.map((o) => o.nombre)).toEqual(["Álamo", "Papas"]);
    expect(guia.grupos[1]?.opciones).toEqual([
      { nombre: "Ñoqui", descripcion: "Papa" },
      { nombre: "Rosa", descripcion: "Tomate y crema" },
    ]);
  });

  it("una opción compartida entre platos no se repite y manda la primera descripción", () => {
    const guia = guiaDeLaCarta([
      plato([grupo("Salsas", op("Rosa", "Tomate y crema"))]),
      plato([grupo("Salsas", op("Rosa", "Otra"), op("Fileto", "Tomate"))]),
    ]);
    expect(guia.grupos).toEqual([
      {
        titulo: "Salsas",
        opciones: [
          { nombre: "Fileto", descripcion: "Tomate" },
          { nombre: "Rosa", descripcion: "Tomate y crema" },
        ],
      },
    ]);
  });

  it("ignora títulos, nombres y descripciones en blanco", () => {
    const guia = guiaDeLaCarta([
      plato([grupo("  ", op("Rosa", "x")), grupo("Salsas", op(" ", "x"), op("Rosa", "   "))]),
    ]);
    expect(guia.grupos).toEqual([]);
  });

  it("un grupo SIN marca no entra aunque todas sus opciones tengan descripción; uno marcado sí", () => {
    const guia = guiaDeLaCarta([
      plato(
        [sinMarca("Guarniciones", op("Papas", "Fritas"), op("Puré", "Papa y manteca"))],
        [grupo("Salsas", op("Rosa", "Tomate y crema"))],
      ),
    ]);
    expect(guia.grupos.map((g) => g.titulo)).toEqual(["Salsas"]);
    expect(guiaDeLaCarta([plato([sinMarca("Guarniciones", op("Papas", "Fritas"))])])).toEqual({
      grupos: [],
    });
  });

  it("la marca es del grupo de cada plato: con el mismo título, solo cuentan las opciones del plato donde está marcado", () => {
    const guia = guiaDeLaCarta([
      plato([sinMarca("Salsas", op("Rosa", "No cuenta"), op("Crema", "Tampoco"))]),
      plato([grupo("Salsas", op("Fileto", "Tomate"))]),
    ]);
    expect(guia.grupos).toEqual([
      { titulo: "Salsas", opciones: [{ nombre: "Fileto", descripcion: "Tomate" }] },
    ]);
  });

  it("un grupo marcado sin ninguna opción con descripción no deja guía ni título vacío", () => {
    expect(guiaDeLaCarta([plato([grupo("Salsas", op("Rosa"), op("Crema", "  "))])])).toEqual({
      grupos: [],
    });
  });

  it("una marca que no es exactamente true no cuenta (todo nace cerrado)", () => {
    const rara = { titulo: "Salsas", enGuia: "true", opciones: [op("Rosa", "x")] } as unknown;
    expect(guiaDeLaCarta([plato([rara as Grupo])])).toEqual({ grupos: [] });
  });
});
