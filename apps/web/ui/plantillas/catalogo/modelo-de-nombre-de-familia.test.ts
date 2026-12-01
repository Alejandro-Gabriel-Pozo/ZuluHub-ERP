import { describe, expect, it } from "vitest";
import { armarElFormularioDeNombreDeFamilia } from "./modelo-de-nombre-de-familia";

describe("armarElFormularioDeNombreDeFamilia", () => {
  it("familia nueva: nombre vacío, «Cancelar» y ‹ vuelven a la lista", () => {
    expect(armarElFormularioDeNombreDeFamilia(null, true)).toEqual({
      nombre: { etiqueta: "Nombre", valorInicial: "" },
      guardar: "Guardar",
      cancelar: { href: "/catalogo/familias", texto: "Cancelar" },
      volver: { href: "/catalogo/familias", etiqueta: "Volver a la lista" },
      puedeGuardar: true,
    });
  });

  it("renombrar: con el nombre actual; «Cancelar» y ‹ vuelven a la ficha de la familia", () => {
    const f = armarElFormularioDeNombreDeFamilia({ id: "f-1", nombre: "Cafés" }, true);
    expect(f.nombre.valorInicial).toBe("Cafés");
    expect(f.cancelar.href).toBe("/catalogo/familias/f-1");
    expect(f.volver.href).toBe("/catalogo/familias/f-1");
  });

  it.each([[false], [undefined]])(
    "sin permiso (%s) «Guardar» sale apagado: cierra ante la duda",
    (puede) => {
      expect(armarElFormularioDeNombreDeFamilia(null, puede).puedeGuardar).toBe(false);
    },
  );
});
