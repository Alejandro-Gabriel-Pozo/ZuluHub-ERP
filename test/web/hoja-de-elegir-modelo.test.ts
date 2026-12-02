import { describe, expect, it } from "vitest";
import {
  armarLaHoja,
  type GrupoDeclarado,
  type OpcionDeLaHoja,
} from "../../apps/web/ui/plantillas/recetas/modelo-de-hoja-de-elegir";

/**
 * La hoja de elegir de la receta (DEC-PRO-010): grupos por clase en el orden declarado, filas en el orden en que llegan, búsqueda «contiene» sin distinguir mayúsculas, el buscador vacío muestra todo
 * y nada desaparece por no pertenecer a un grupo declarado.
 */
const GRUPOS: readonly GrupoDeclarado[] = [
  { clave: "MP", rotulo: "Materia prima" },
  { clave: "EL", rotulo: "Elaborado" },
  { clave: "RV", rotulo: "Reventa" },
];
const OPCIONES: readonly OpcionDeLaHoja[] = [
  { valor: "1", nombre: "Gaseosa", unidad: "Unidad", grupo: "RV" },
  { valor: "2", nombre: "Harina", unidad: "Kilogramo", grupo: "MP" },
  { valor: "3", nombre: "Salsa", unidad: "Litro", grupo: "EL" },
  { valor: "4", nombre: "Sal fina", unidad: "Gramo", grupo: "MP" },
];

const nombres = (g: ReturnType<typeof armarLaHoja>) =>
  g.map((x) => [x.rotulo, x.filas.map((f) => f.nombre)]);

describe("armarLaHoja", () => {
  it("sin buscar muestra todo, agrupado en el orden declarado y con la unidad de cada fila", () => {
    const hoja = armarLaHoja(OPCIONES, "", GRUPOS);
    expect(nombres(hoja)).toEqual([
      ["Materia prima", ["Harina", "Sal fina"]],
      ["Elaborado", ["Salsa"]],
      ["Reventa", ["Gaseosa"]],
    ]);
    expect(hoja[0]?.filas[0]).toEqual({ valor: "2", nombre: "Harina", unidad: "Kilogramo" });
  });

  it("un buscador en blanco es lo mismo que vacío", () => {
    expect(armarLaHoja(OPCIONES, "   ", GRUPOS)).toEqual(armarLaHoja(OPCIONES, "", GRUPOS));
  });

  it("busca por lo que el nombre CONTIENE, sin distinguir mayúsculas, y un grupo sin coincidencias no se muestra", () => {
    expect(nombres(armarLaHoja(OPCIONES, "SAL", GRUPOS))).toEqual([
      ["Materia prima", ["Sal fina"]],
      ["Elaborado", ["Salsa"]],
    ]);
    expect(nombres(armarLaHoja(OPCIONES, " ari ", GRUPOS))).toEqual([
      ["Materia prima", ["Harina"]],
    ]);
  });

  it("sin coincidencias la lista queda vacía", () => {
    expect(armarLaHoja(OPCIONES, "caja", GRUPOS)).toEqual([]);
    expect(armarLaHoja([], "", GRUPOS)).toEqual([]);
  });

  it("sin grupos declarados (el producto de la receta) es una lista plana sin título y sin unidad", () => {
    const productos: readonly OpcionDeLaHoja[] = [
      { valor: "a", nombre: "Pizza" },
      { valor: "b", nombre: "Flan" },
    ];
    expect(armarLaHoja(productos, "", [])).toEqual([
      {
        clave: "",
        rotulo: null,
        filas: [
          { valor: "a", nombre: "Pizza", unidad: null },
          { valor: "b", nombre: "Flan", unidad: null },
        ],
      },
    ]);
  });

  it("una fila de un grupo que nadie declaró no desaparece: queda al final, sin título", () => {
    const hoja = armarLaHoja(
      [...OPCIONES, { valor: "9", nombre: "Misterio", unidad: "Unidad", grupo: "XX" }],
      "",
      GRUPOS,
    );
    expect(hoja.at(-1)).toMatchObject({ rotulo: null, filas: [{ nombre: "Misterio" }] });
  });

  it("compara con la clave del nombre (NFC y minúsculas): «Café» se encuentra escribiendo «CAFÉ»", () => {
    const cafe: readonly OpcionDeLaHoja[] = [{ valor: "c", nombre: "Café", grupo: "MP" }];
    expect(nombres(armarLaHoja(cafe, "CAFÉ", GRUPOS))).toEqual([["Materia prima", ["Cafe\u0301"]]]);
  });
});
