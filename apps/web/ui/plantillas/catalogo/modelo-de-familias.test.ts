import { describe, expect, it } from "vitest";
import {
  armarElEnlaceDeNuevaFamilia,
  armarLaListaDeFamilias,
  rutaDelNombreDeLaFamilia,
} from "./modelo-de-familias";

const F = { id: "f-1", nombre: "Cafés", activa: true, version: 4, miembros: 3 };

describe("armarLaListaDeFamilias", () => {
  it("activa: sin marca, «3 productos» y el botón pide desactivar con la versión que se vio", () => {
    expect(armarLaListaDeFamilias([F], true)).toEqual([
      {
        id: "f-1",
        nombre: "Cafés",
        href: "/catalogo/familias/f-1",
        productos: "3 productos",
        marca: null,
        boton: "Desactivar",
        activaPedida: false,
        version: 4,
        puede: true,
      },
    ]);
  });

  it("desactivada: con la marca «Desactivado» y el botón pide reactivar; con un solo producto, en singular", () => {
    expect(armarLaListaDeFamilias([{ ...F, activa: false, miembros: 1 }], true)).toMatchObject([
      { productos: "1 producto", marca: "Desactivado", boton: "Reactivar", activaPedida: true },
    ]);
  });

  it("sin permiso el botón sigue ahí pero apagado, y conserva el orden recibido", () => {
    const filas = armarLaListaDeFamilias([F, { ...F, id: "f-2", nombre: "Postres" }], false);
    expect(filas.map((f) => [f.nombre, f.puede])).toEqual([
      ["Cafés", false],
      ["Postres", false],
    ]);
  });

  it("sin familias no hay filas", () => {
    expect(armarLaListaDeFamilias([], true)).toEqual([]);
  });
});

describe("«Nueva familia» y el nombre", () => {
  it("con permiso, «Nueva familia» lleva al alta; sin permiso no se ofrece", () => {
    expect(armarElEnlaceDeNuevaFamilia(true)).toEqual({
      href: "/catalogo/familias/nueva",
      texto: "Nueva familia",
    });
    expect(armarElEnlaceDeNuevaFamilia(false)).toBeNull();
  });

  it("el nombre de una familia cuelga de su ficha", () => {
    expect(rutaDelNombreDeLaFamilia("f-1")).toBe("/catalogo/familias/f-1/nombre");
  });
});
