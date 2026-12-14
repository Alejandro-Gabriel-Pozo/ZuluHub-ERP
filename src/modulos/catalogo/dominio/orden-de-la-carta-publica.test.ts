import { describe, expect, it } from "vitest";
import type { ProductoPublicado } from "../../../puertos/vidriera-publica";
import type { FamiliaLeida, ProductoLeido, SeccionLeida } from "./carta-publicada";
import { enElOrdenDeLaSeccion } from "./orden-de-la-carta-publica";

/** El orden de los productos de una sección en la carta pública (DEC-CAT-048): «Alfabético» intacta; «A mano», el orden guardado con la familia en su lugar y sus productos juntos. Pura. */
const S = "s";
const leido = (id: string, nombre: string, lugar: number | null = null): ProductoLeido => ({
  id,
  nombre,
  descripcion: null,
  seccionId: S,
  activo: true,
  precioBase: null,
  grupos: [],
  foto: null,
  fotoVisible: true,
  lugarEnLaCarta: lugar,
});
const publicado = (id: string): ProductoPublicado => ({ id }) as unknown as ProductoPublicado;
const PRODUCTOS = [
  leido("a", "Agua", 3),
  leido("c", "Cortado"),
  leido("e", "Espresso"),
  leido("j", "Jugo", 0),
  leido("s", "Soda"),
];
const FAMILIA: FamiliaLeida = {
  id: "f",
  nombre: "Cafés",
  activa: true,
  agruparEnCarta: true,
  orden: 1,
  miembros: [
    { productoId: "e", seccionId: S, nombreEnLaFamilia: null },
    { productoId: "c", seccionId: S, nombreEnLaFamilia: null },
  ],
};
const seccion = (orden?: SeccionLeida["ordenDeRenglones"]): SeccionLeida => ({
  id: S,
  nombre: "Bebidas",
  activa: true,
  ...(orden === undefined ? {} : { ordenDeRenglones: orden }),
});
const ids = (xs: readonly ProductoPublicado[]) => xs.map((x) => x.id);
const TODOS = ["a", "c", "e", "j", "s"].map(publicado);

describe("enElOrdenDeLaSeccion", () => {
  it("«Alfabético» (o sin el dato, lecturas viejas) deja los productos exactamente como llegaron", () => {
    for (const s of [seccion(), seccion("ALFABETICO")]) {
      const salida = enElOrdenDeLaSeccion({ productos: PRODUCTOS, familias: [FAMILIA] }, s, TODOS);
      expect(salida).toBe(TODOS);
    }
  });

  it("«A mano»: por el lugar guardado, la familia en su lugar con sus productos en el orden de la familia, y lo sin lugar al final por nombre", () => {
    expect(
      ids(
        enElOrdenDeLaSeccion(
          { productos: PRODUCTOS, familias: [FAMILIA] },
          seccion("A_MANO"),
          TODOS,
        ),
      ),
    ).toEqual(["j", "e", "c", "a", "s"]);
  });

  it("sin familias, cada producto es su propio renglón; un producto que no se publicó no aparece y los demás siguen en su orden", () => {
    expect(
      ids(
        enElOrdenDeLaSeccion(
          { productos: PRODUCTOS },
          seccion("A_MANO"),
          ["a", "c", "j", "s"].map(publicado),
        ),
      ),
    ).toEqual(["j", "a", "c", "s"]);
  });

  it("un publicado que no es de ningún renglón (no debería pasar) va al final, como llegó: nunca se pierde un plato", () => {
    expect(
      ids(
        enElOrdenDeLaSeccion(
          { productos: [leido("j", "Jugo", 0)] },
          seccion("A_MANO"),
          ["x", "j"].map(publicado),
        ),
      ),
    ).toEqual(["j", "x"]);
  });
});
