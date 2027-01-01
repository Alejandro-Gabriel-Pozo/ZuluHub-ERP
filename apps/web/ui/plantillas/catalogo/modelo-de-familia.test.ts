import { describe, expect, it } from "vitest";
import {
  armarLaFichaDeFamilia,
  armarLosCandidatosDeFamilia,
  type FamiliaParaLaPantalla,
} from "./modelo-de-familia";
import { rutaDeAgregarAFamilia, rutaDeLaFamilia } from "./modelo-de-familias";

const FAMILIA: FamiliaParaLaPantalla = {
  id: "f-1",
  nombre: "Cafés",
  activa: true,
  version: 4,
  agruparEnCarta: true,
  agruparEnPos: false,
  formaElegida: null,
  mayorPrecioPrimero: false,
  miembros: [
    { productoId: "p-1", nombre: "Cortado", nombreEnLaFamilia: null, activo: true },
    { productoId: "p-2", nombre: "Lágrima", nombreEnLaFamilia: "Chico", activo: false },
  ],
};

describe("las direcciones de la familia", () => {
  it("la ficha y agregar cuelgan de la lista", () => {
    expect(rutaDeLaFamilia("f-1")).toBe("/catalogo/familias/f-1");
    expect(rutaDeAgregarAFamilia("f-1")).toBe("/catalogo/familias/f-1/agregar");
  });
});

describe("el nombre dentro de la familia en la ficha", () => {
  it("sin nombre corto se ve el completo y el campo sale vacío; con nombre corto se ve ese y debajo «Nombre completo: …»", () => {
    const [sin, con] = armarLaFichaDeFamilia(FAMILIA, true).miembros;
    expect(sin).toMatchObject({ nombre: "Cortado", nombreCompleto: null });
    expect(sin?.nombreEnLaFamilia).toEqual({
      etiqueta: "Nombre dentro de la familia",
      ayuda:
        "Es lo que se ve dentro de la familia, en la carta y en el POS. Si lo dejás vacío, se ve el nombre completo.",
      valorInicial: "",
      guardar: "Guardar",
    });
    expect(con).toMatchObject({ nombre: "Chico", nombreCompleto: "Nombre completo: Lágrima" });
    expect(con?.nombreEnLaFamilia.valorInicial).toBe("Chico");
  });
});

describe("armarLaFichaDeFamilia", () => {
  it("trae los interruptores con su estado, los productos con sus marcas y «Agregar producto» con permiso", () => {
    const ficha = armarLaFichaDeFamilia(FAMILIA, true);
    expect(ficha).toMatchObject({
      id: "f-1",
      nombre: "Cafés",
      marca: null,
      version: 4,
      interruptores: {
        carta: { etiqueta: "Agrupar en la carta", marcada: true, visible: true },
        pos: { etiqueta: "Agrupar en el POS", marcada: false },
        mayorPrecio: { etiqueta: "Mayor precio primero", marcada: false },
        guardar: "Guardar",
        puede: true,
      },
      agregar: { href: "/catalogo/familias/f-1/agregar", texto: "Agregar producto" },
    });
    expect(ficha.miembros.map((m) => [m.nombre, m.marca, m.puede])).toEqual([
      ["Cortado", null, true],
      ["Chico", "Desactivado", true],
    ]);
    expect(ficha.miembros[0]).toMatchObject({
      quitar: "Quitar",
      confirmar: "¿Quitar? Sale suelto en la carta y en el POS.",
      siQuitar: "Sí, quitar",
      noQuitar: "No",
    });
  });

  it("el selector de forma trae las tres opciones con los nombres del dueño y ninguna marcada mientras nadie eligió", () => {
    const { forma } = armarLaFichaDeFamilia(FAMILIA, true).interruptores;
    expect(forma).toEqual({
      rotulo: "Cómo se muestra en la carta",
      opciones: [
        { id: "DESCRIPCION", etiqueta: "Descripción" },
        { id: "TABLA", etiqueta: "Tabla" },
        { id: "EN_FILA", etiqueta: "En fila" },
      ],
      elegida: null,
      visible: true,
    });
    expect(
      armarLaFichaDeFamilia({ ...FAMILIA, formaElegida: "TABLA" }, true).interruptores.forma
        .elegida,
    ).toBe("TABLA");
  });

  it("«Mayor precio primero» refleja el estado de la familia: apagado por defecto, marcado cuando está encendido", () => {
    expect(armarLaFichaDeFamilia(FAMILIA, true).interruptores.mayorPrecio.marcada).toBe(false);
    expect(
      armarLaFichaDeFamilia({ ...FAMILIA, mayorPrecioPrimero: true }, true).interruptores
        .mayorPrecio,
    ).toEqual({ etiqueta: "Mayor precio primero", marcada: true });
  });

  it("una familia desactivada lleva su marca", () => {
    expect(armarLaFichaDeFamilia({ ...FAMILIA, activa: false }, true).marca).toBe("Desactivado");
  });

  it("sin permiso «Guardar» y «Quitar» salen apagados y «Agregar producto» no se ofrece", () => {
    const ficha = armarLaFichaDeFamilia(FAMILIA, false);
    expect(ficha.interruptores.puede).toBe(false);
    expect(ficha.miembros.every((m) => !m.puede)).toBe(true);
    expect(ficha.agregar).toBeNull();
    expect(ficha.nombreDeLaFamilia).toEqual({ texto: "Nombre", href: null });
  });

  it("«Nombre» lleva a renombrar la familia cuando se puede editar", () => {
    expect(armarLaFichaDeFamilia(FAMILIA, true).nombreDeLaFamilia).toEqual({
      texto: "Nombre",
      href: `/catalogo/familias/${FAMILIA.id}/nombre`,
    });
  });
});

describe("armarLosCandidatosDeFamilia", () => {
  const dato = {
    familia: { id: "f-1", nombre: "Cafés", version: 4 },
    candidatos: [
      { id: "p-3", nombre: "Latte", faltaCompletar: false },
      { id: "p-4", nombre: "Moka", faltaCompletar: true },
    ],
    siguiente: "clave",
  };

  it("arma el buscador, las filas (la que falta completar sale apagada), la versión que se vio y la página siguiente", () => {
    const c = armarLosCandidatosDeFamilia(dato, "la", true);
    expect(c.version).toBe(4);
    expect(c.buscador).toEqual({
      accion: "/catalogo/familias/f-1/agregar",
      etiqueta: "Buscar",
      boton: "Buscar",
      valorInicial: "la",
    });
    expect(c.filas).toEqual([
      { id: "p-3", nombre: "Latte", donde: "", apagada: false },
      { id: "p-4", nombre: "Moka", donde: "Falta completar", apagada: true },
    ]);
    expect(c.cancelar.href).toBe("/catalogo/familias/f-1");
    expect(c.siguiente?.href).toBe("/catalogo/familias/f-1/agregar?texto=la&despues=clave");
  });

  it("sin permiso todos salen apagados y sin más páginas no hay «siguiente»", () => {
    const c = armarLosCandidatosDeFamilia({ ...dato, siguiente: null }, "", false);
    expect(c.filas.every((f) => f.apagada)).toBe(true);
    expect(c.siguiente).toBeNull();
  });
});
