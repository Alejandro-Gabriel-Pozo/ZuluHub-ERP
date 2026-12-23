import { describe, expect, it } from "vitest";
import {
  armarLosPlatos,
  rutaDeLaParte,
  type PlatosDeLaPantalla,
} from "../../apps/web/ui/plantillas/carta/modelo-de-platos-de-la-carta";

/**
 * El modelo de los chips y de la lista de platos de «Carta en línea» (DEC-CAT-048 y DEC-CAT-049): solo textos ya aprobados, los chips como pestañas (solo el elegido marcado), las flechas sin replicar
 * permisos (solo apagadas donde no hay adónde ir), los sin sección sin flechas ni «Agregar producto», la familia sin hoja, «Sin precio» y «Oculto».
 */
const S = "7e2a1b3c-4d5e-4f60-8a1b-2c3d4e5f6a7b";
const PLATO = {
  tipo: "PRODUCTO" as const,
  id: "p-1",
  nombre: "Provoleta",
  version: 7,
  precio: "$ 6.800",
  oculto: false,
  foto: {
    direccion: "https://res.cloudinary.com/demo/image/upload/v1/a.jpg",
    miniatura: "/m.webp",
  },
  fotoVisible: false,
};
const platos = (extra: Partial<PlatosDeLaPantalla> = {}): PlatosDeLaPantalla => ({
  secciones: [
    { id: S, nombre: "Entradas", cantidad: 3 },
    { id: "otra", nombre: "Postres", cantidad: 0 },
  ],
  sinSeccion: 0,
  elegida: {
    seccionId: S,
    versionDelOrden: 4,
    renglones: [
      { tipo: "FAMILIA", id: "f-1", nombre: "Empanadas" },
      PLATO,
      {
        ...PLATO,
        id: "p-2",
        nombre: "Rabas",
        precio: null,
        oculto: true,
        foto: null,
        fotoVisible: true,
      },
    ],
  },
  ...extra,
});

describe("armarLosPlatos", () => {
  it("los chips: Portada, cada sección con su cantidad, y Nueva sección; solo el elegido marcado; «Sin sección» solo si hay alguno", () => {
    const enPortada = armarLosPlatos(platos(), { tipo: "PORTADA" }, "Portada");
    expect(enPortada.partes).toEqual([
      { href: "/catalogo/carta-en-linea", texto: "Portada", actual: true },
      { href: rutaDeLaParte(S), texto: "Entradas", actual: false, cantidad: 3 },
      { href: rutaDeLaParte("otra"), texto: "Postres", actual: false, cantidad: 0 },
      { href: "/catalogo/secciones/nueva", texto: "Nueva sección", actual: false, accion: true },
    ]);
    expect(enPortada.lista).toBeNull();
    const conSin = armarLosPlatos(
      platos({ sinSeccion: 2 }),
      { tipo: "SECCION", seccionId: S },
      "Portada",
    );
    expect(conSin.partes.filter((p) => p.actual).map((p) => p.texto)).toEqual(["Entradas"]);
    expect(conSin.partes[3]).toEqual({
      href: "/catalogo/carta-en-linea?seccion=sin",
      texto: "Sin sección",
      actual: false,
      cantidad: 2,
    });
  });

  it("una sección: las filas con precio, «Sin precio» y «Oculto»; la familia no abre hoja; las flechas apagadas solo en los extremos", () => {
    const m = armarLosPlatos(platos(), { tipo: "SECCION", seccionId: S }, "Portada");
    const filas = m.lista?.filas ?? [];
    expect(filas.map((f) => [f.nombre, f.precio, f.oculto])).toEqual([
      ["Empanadas", null, null],
      ["Provoleta", "$ 6.800", null],
      ["Rabas", "Sin precio", "Oculto"],
    ]);
    expect(filas[0]?.hoja).toBeNull();
    expect(filas[1]?.hoja).toEqual({
      productoId: "p-1",
      version: 7,
      nombre: "Provoleta",
      oculto: false,
      foto: PLATO.foto.direccion,
      miniatura: "/m.webp",
      fotoVisible: false,
    });
    expect(filas[2]?.hoja).toMatchObject({ foto: "", miniatura: null, oculto: true });
    expect(filas.map((f) => [f.flechas?.subir.apagada, f.flechas?.bajar.apagada])).toEqual([
      [true, false],
      [false, false],
      [false, true],
    ]);
    expect(filas[1]?.flechas?.subir).toEqual({
      etiqueta: "Subir Provoleta",
      campo: "subir",
      valor: "1",
      apagada: false,
    });
    expect(filas[1]?.flechas?.bajar.etiqueta).toBe("Bajar Provoleta");
    expect(m.lista?.movimiento).toEqual({
      seccionId: S,
      versionDelOrden: 4,
      renglones: [
        { tipo: "FAMILIA", id: "f-1" },
        { tipo: "PRODUCTO", id: "p-1" },
        { tipo: "PRODUCTO", id: "p-2" },
      ],
    });
    expect(m.lista?.agregar).toEqual({
      href: `/catalogo/secciones/${S}/agregar`,
      texto: "Agregar producto",
    });
  });

  it("los sin sección: sin flechas, sin movimiento y sin «Agregar producto»", () => {
    const m = armarLosPlatos(
      platos({
        sinSeccion: 1,
        elegida: { seccionId: null, versionDelOrden: null, renglones: [PLATO] },
      }),
      { tipo: "SECCION", seccionId: null },
      "Portada",
    );
    expect(m.partes.find((p) => p.actual)?.texto).toBe("Sin sección");
    expect(m.lista?.filas[0]?.flechas).toBeNull();
    expect(m.lista?.movimiento).toBeNull();
    expect(m.lista?.agregar).toBeNull();
  });

  it("una sección que no existe (o ajena) no trae lista ni marca chip", () => {
    const m = armarLosPlatos(
      platos({ elegida: null }),
      { tipo: "SECCION", seccionId: "x" },
      "Portada",
    );
    expect(m.lista).toBeNull();
    expect(m.partes.some((p) => p.actual)).toBe(false);
  });

  it("los textos de la hoja son los ya aprobados (foto de la ficha, ocultar, guardar, cancelar, cerrar)", () => {
    expect(armarLosPlatos(platos(), { tipo: "PORTADA" }, "Portada").hoja).toEqual({
      direccion: "Dirección de la imagen",
      direccionNoSirve: expect.any(String) as string,
      quitar: "Quitar",
      mostrarEnLaCarta: "Mostrar en la carta",
      ocultar: "Ocultar",
      volverAMostrar: "Volver a mostrar",
      guardar: "Guardar",
      cancelar: "Cancelar",
      cerrar: "Cerrar",
    });
  });
});
