import { describe, expect, it } from "vitest";
import {
  CAMPO_DE_AGREGAR,
  CAMPO_DE_BAJAR,
  CAMPO_DE_NO_OFRECER,
  CAMPO_DE_QUITAR,
  CAMPO_DE_SUBIR,
  CAMPO_DE_VOLVER_A_OFRECER,
  RUTA_DE_LA_SECCION_NUEVA,
  RUTA_DE_SECCIONES,
  armarElFormularioDeSeccion,
  armarLaListaDeSecciones,
  armarLaOfertaDeLaFila,
  armarLosCandidatos,
  armarUnaSeccion,
  rutaDeAgregarProducto,
  rutaDeLaSeccion,
  rutaDelNombreDeLaSeccion,
  sePuedeGuardarElNombre,
  type CandidatosDeLaPantalla,
  type SeccionDeLaLista,
  type UnaSeccionDeLaPantalla,
} from "../../apps/web/ui/plantillas/catalogo/modelo-de-secciones";

/**
 * El modelo de vista de «Secciones de la carta» (A8, partes 1 y 2; maqueta `productos-secciones.html`), con los textos reales del catálogo: el orden de la lista (activas primero, desactivadas al
 * final sin flechas), qué flechas salen apagadas, qué se ofrece sin permiso, lo que viaja ligado a la acción, la página de una sección y el formulario del nombre.
 */
const A = "0b9f6a1e-2c3d-4e5f-8a7b-9c0d1e2f3a4b";
const B = "5c1d2e3f-4a5b-4c6d-8e7f-0a1b2c3d4e5f";
const C = "7d2e1f00-1111-4222-8333-944455556666";
const D = "9a8b7c6d-1111-4222-8333-944455556666";

const CAFES: SeccionDeLaLista = { id: A, nombre: "Cafés", activa: true, version: 3 };
const POSTRES: SeccionDeLaLista = { id: B, nombre: "Postres", activa: false, version: 1 };
const BEBIDAS: SeccionDeLaLista = { id: C, nombre: "Bebidas", activa: true, version: 5 };
const COMER: SeccionDeLaLista = { id: D, nombre: "Para comer", activa: true, version: 2 };

describe("las direcciones", () => {
  it("siguen el patrón de /catalogo/productos", () => {
    expect(RUTA_DE_SECCIONES).toBe("/catalogo/secciones");
    expect(RUTA_DE_LA_SECCION_NUEVA).toBe("/catalogo/secciones/nueva");
    expect(rutaDeLaSeccion(A)).toBe(`/catalogo/secciones/${A}`);
    expect(rutaDelNombreDeLaSeccion(A)).toBe(`/catalogo/secciones/${A}/nombre`);
    expect(rutaDeAgregarProducto(A)).toBe(`/catalogo/secciones/${A}/agregar`);
  });

  it("«Quitar» y los candidatos viajan con los nombres que lee la acción", () => {
    expect([CAMPO_DE_QUITAR, CAMPO_DE_AGREGAR]).toEqual(["quitar", "agregar"]);
  });

  it("las flechas viajan con los nombres que lee la acción", () => {
    expect([CAMPO_DE_SUBIR, CAMPO_DE_BAJAR]).toEqual(["subir", "bajar"]);
  });
});

describe("armarLaListaDeSecciones", () => {
  const lista = armarLaListaDeSecciones([CAFES, POSTRES, BEBIDAS, COMER], true);

  it("las activas van primero en el orden que viene, y las desactivadas al final, sin importar dónde estaban", () => {
    expect(lista.filas.map((f) => f.nombre)).toEqual(["Cafés", "Bebidas", "Para comer", "Postres"]);
  });

  it("cada fila lleva el enlace a su sección; las desactivadas, la marca «Desactivado»", () => {
    expect(lista.filas.map((f) => [f.id, f.href, f.marca])).toEqual([
      [A, `/catalogo/secciones/${A}`, null],
      [C, `/catalogo/secciones/${C}`, null],
      [D, `/catalogo/secciones/${D}`, null],
      [B, `/catalogo/secciones/${B}`, "Desactivado"],
    ]);
  });

  it("las flechas de las activas se nombran con la sección, y las desactivadas no tienen", () => {
    expect(lista.filas[0]?.flechas?.subir.etiqueta).toBe("Subir Cafés");
    expect(lista.filas[0]?.flechas?.bajar.etiqueta).toBe("Bajar Cafés");
    expect(lista.filas[1]?.flechas?.subir.etiqueta).toBe("Subir Bebidas");
    expect(lista.filas[3]?.flechas).toBeNull();
  });

  it("cada flecha viaja con su nombre de campo", () => {
    expect(lista.filas[1]?.flechas?.subir.campo).toBe("subir");
    expect(lista.filas[1]?.flechas?.bajar.campo).toBe("bajar");
  });

  it("la primera activa no sube y la última activa no baja (la desactivada del final no cuenta); las del medio, sí", () => {
    expect(
      lista.filas.slice(0, 3).map((f) => [f.flechas?.subir.apagada, f.flechas?.bajar.apagada]),
    ).toEqual([
      [true, false],
      [false, false],
      [false, true],
    ]);
  });

  it("una sola activa no se mueve; una carta sin activas no tiene flechas", () => {
    const sola = armarLaListaDeSecciones([POSTRES, CAFES], true);
    expect([sola.filas[0]?.flechas?.subir.apagada, sola.filas[0]?.flechas?.bajar.apagada]).toEqual([
      true,
      true,
    ]);
    const ninguna = armarLaListaDeSecciones([POSTRES], true);
    expect(ninguna.filas.map((f) => f.flechas)).toEqual([null]);
    expect(ninguna.vistas).toEqual([]);
  });

  it("lo que la persona vio: las activas en el orden en que se ven, cada una con su versión (sin las desactivadas)", () => {
    expect(lista.vistas).toEqual([
      { seccionId: A, versionEsperada: 3 },
      { seccionId: C, versionEsperada: 5 },
      { seccionId: D, versionEsperada: 2 },
    ]);
  });

  it("con permiso sale «Nueva sección»", () => {
    expect(lista.nueva).toEqual({ href: "/catalogo/secciones/nueva", texto: "Nueva sección" });
  });

  it.each([false, undefined])(
    "sin permiso (%s) no sale «Nueva sección» y todas las flechas salen apagadas, pero se ve todo",
    (puede) => {
      const sin = armarLaListaDeSecciones([CAFES, POSTRES, BEBIDAS], puede);
      expect(sin.nueva).toBeNull();
      expect(sin.filas.map((f) => f.nombre)).toEqual(["Cafés", "Bebidas", "Postres"]);
      expect(
        sin.filas.flatMap((f) => [f.flechas?.subir.apagada, f.flechas?.bajar.apagada]),
      ).toEqual([true, true, true, true, undefined, undefined]);
    },
  );

  it("sin secciones: ninguna fila, nada ligado, y «Nueva sección» con permiso", () => {
    const vacia = armarLaListaDeSecciones([], true);
    expect(vacia.filas).toEqual([]);
    expect(vacia.vistas).toEqual([]);
    expect(vacia.nueva).not.toBeNull();
  });

  it("usa el diccionario si se lo dan", () => {
    const propia = armarLaListaDeSecciones([CAFES, POSTRES], true, {
      "catalogo.estado.desactivado": "Apagada",
      "catalogo.seccion.nueva": "Crear",
    });
    expect(propia.filas[1]?.marca).toBe("Apagada");
    expect(propia.nueva?.texto).toBe("Crear");
  });
});

describe("armarUnaSeccion", () => {
  const productos = [
    { id: "p1", nombre: "Cortado", version: 4 },
    { id: "p2", nombre: "Espresso", version: 9 },
  ];
  const dato = (
    seccion: SeccionDeLaLista,
    siguiente: string | null = null,
  ): UnaSeccionDeLaPantalla => ({
    seccion,
    productos,
    siguiente,
  });

  it("una sección activa: su nombre de título, vuelta a la lista, «Nombre», «Desactivar» y sus productos", () => {
    const s = armarUnaSeccion(dato(CAFES), true);
    expect(s).toEqual({
      id: A,
      titulo: "Cafés",
      volver: { href: "/catalogo/secciones", etiqueta: "Volver a la lista" },
      marca: null,
      nombre: { texto: "Nombre", href: `/catalogo/secciones/${A}/nombre` },
      estado: { reactivar: false, texto: "Desactivar", apagado: false },
      agregar: { texto: "Agregar producto", href: `/catalogo/secciones/${A}/agregar` },
      productos: [
        { id: "p1", nombre: "Cortado", etiquetaDeQuitar: "Quitar Cortado", oferta: null },
        { id: "p2", nombre: "Espresso", etiquetaDeQuitar: "Quitar Espresso", oferta: null },
      ],
      quitar: { texto: "Quitar", apagado: false },
      vistas: [
        { productoId: "p1", versionEsperada: 4 },
        { productoId: "p2", versionEsperada: 9 },
      ],
      siguiente: null,
    });
  });

  it("la versión de cada producto NO sale en las filas: viaja solo en lo que la página liga a la acción", () => {
    const s = armarUnaSeccion(dato(CAFES), true);
    for (const fila of s.productos)
      expect(Object.keys(fila)).toEqual(["id", "nombre", "etiquetaDeQuitar", "oferta"]);
  });

  it("una sección desactivada: la marca «Desactivado» y «Reactivar»", () => {
    const s = armarUnaSeccion(dato(POSTRES), true);
    expect(s.marca).toBe("Desactivado");
    expect(s.estado).toEqual({ reactivar: true, texto: "Reactivar", apagado: false });
  });

  it.each([false, undefined])(
    "sin permiso (%s): «Nombre» sin enlace y «Desactivar» apagado, pero se ve todo",
    (puede) => {
      const s = armarUnaSeccion(dato(CAFES), puede);
      expect(s.nombre).toEqual({ texto: "Nombre", href: null });
      expect(s.estado.apagado).toBe(true);
      expect(s.agregar).toEqual({ texto: "Agregar producto", href: null });
      expect(s.quitar).toEqual({ texto: "Quitar", apagado: true });
      expect(s.productos.map((p) => p.id)).toEqual(["p1", "p2"]);
    },
  );

  it("si hay otra página, «Página siguiente» lleva a la dirección de la sección con la clave de la página", () => {
    const s = armarUnaSeccion(dato(CAFES, `${B}:espresso`), true);
    expect(s.siguiente).toEqual({
      href: `/catalogo/secciones/${A}?despues=${encodeURIComponent(`${B}:espresso`)}`,
      texto: "Página siguiente",
    });
  });

  it("una sección sin productos no dice nada", () => {
    const s = armarUnaSeccion({ seccion: CAFES, productos: [], siguiente: null }, true);
    expect(s.productos).toEqual([]);
    expect(s.vistas).toEqual([]);
  });

  it("usa el diccionario si se lo dan", () => {
    const s = armarUnaSeccion(dato(CAFES), true, {
      "catalogo.accion.desactivar": "Apagar",
      "catalogo.seccion.volver_a_la_lista": "Atrás",
      "catalogo.seccion.agregar_producto": "Sumar",
      "catalogo.accion.quitar": "Sacar",
      "catalogo.seccion.quitar_producto": "Sacar {nombre} de acá",
    });
    expect(s.estado.texto).toBe("Apagar");
    expect(s.volver.etiqueta).toBe("Atrás");
    expect(s.agregar.texto).toBe("Sumar");
    expect(s.quitar.texto).toBe("Sacar");
    expect(s.productos[0]?.etiquetaDeQuitar).toBe("Sacar Cortado de acá");
  });
});

describe("armarLosCandidatos", () => {
  const dato = (siguiente: string | null = null): CandidatosDeLaPantalla => ({
    seccion: CAFES,
    candidatos: [
      { id: "p1", nombre: "Budín", version: 2, faltaCompletar: true, seccion: null },
      { id: "p2", nombre: "Flan", version: 6, faltaCompletar: false, seccion: "Postres" },
      { id: "p3", nombre: "Milanesa", version: 1, faltaCompletar: false, seccion: null },
    ],
    siguiente,
  });

  it("el buscador, las filas con dónde está cada uno, lo que se vio y «Cancelar» a la sección, con los textos aprobados", () => {
    expect(armarLosCandidatos(dato(), "", true)).toEqual({
      seccion: CAFES,
      buscador: {
        accion: `/catalogo/secciones/${A}/agregar`,
        etiqueta: "Buscar",
        boton: "Buscar",
        valorInicial: "",
      },
      filas: [
        { id: "p1", nombre: "Budín", donde: "Falta completar", apagada: true },
        { id: "p2", nombre: "Flan", donde: "Postres", apagada: false },
        { id: "p3", nombre: "Milanesa", donde: "Sin elegir", apagada: false },
      ],
      vistas: [
        { productoId: "p1", versionEsperada: 2 },
        { productoId: "p2", versionEsperada: 6 },
        { productoId: "p3", versionEsperada: 1 },
      ],
      cancelar: { href: `/catalogo/secciones/${A}`, texto: "Cancelar" },
      siguiente: null,
    });
  });

  it.each([false, undefined])(
    "sin permiso (%s): todos los candidatos salen apagados, pero se ven",
    (puede) => {
      const c = armarLosCandidatos(dato(), "", puede);
      expect(c.filas.map((f) => f.apagada)).toEqual([true, true, true]);
    },
  );

  it("uno que falta completar dice «Falta completar» y no su sección, y no se puede elegir", () => {
    const c = armarLosCandidatos(
      {
        seccion: CAFES,
        candidatos: [
          { id: "p1", nombre: "Budín", version: 2, faltaCompletar: true, seccion: "Postres" },
        ],
        siguiente: null,
      },
      "",
      true,
    );
    expect(c.filas).toEqual([
      { id: "p1", nombre: "Budín", donde: "Falta completar", apagada: true },
    ]);
  });

  it("el texto buscado vuelve al campo, y «Página siguiente» conserva el texto y lleva la clave de la página", () => {
    const c = armarLosCandidatos(dato(`${B}:flan`), "fla n", true);
    expect(c.buscador.valorInicial).toBe("fla n");
    expect(c.siguiente).toEqual({
      href: `/catalogo/secciones/${A}/agregar?${new URLSearchParams([
        ["texto", "fla n"],
        ["despues", `${B}:flan`],
      ]).toString()}`,
      texto: "Página siguiente",
    });
  });

  it("sin texto buscado, «Página siguiente» lleva solo la clave de la página", () => {
    const c = armarLosCandidatos(dato(`${B}:flan`), "", true);
    expect(c.siguiente?.href).toBe(
      `/catalogo/secciones/${A}/agregar?despues=${encodeURIComponent(`${B}:flan`)}`,
    );
  });

  it("una lista sin candidatos no dice nada", () => {
    const c = armarLosCandidatos({ seccion: CAFES, candidatos: [], siguiente: null }, "x", true);
    expect(c.filas).toEqual([]);
    expect(c.vistas).toEqual([]);
  });

  it("usa el diccionario si se lo dan", () => {
    const c = armarLosCandidatos(dato(), "", true, {
      "catalogo.lista.buscar": "Encontrar",
      "catalogo.dato.sin_elegir": "Ninguna",
      "catalogo.estado.falta_completar": "Incompleto",
      "catalogo.accion.cancelar": "Volver",
    });
    expect(c.buscador.etiqueta).toBe("Encontrar");
    expect(c.buscador.boton).toBe("Encontrar");
    expect(c.filas.map((f) => f.donde)).toEqual(["Incompleto", "Postres", "Ninguna"]);
    expect(c.cancelar.texto).toBe("Volver");
  });
});

describe("el formulario del nombre", () => {
  it("una sección nueva abre vacía; renombrar, con el nombre actual", () => {
    expect(armarElFormularioDeSeccion(null, true).nombre).toEqual({
      etiqueta: "Nombre",
      valorInicial: "",
    });
    expect(armarElFormularioDeSeccion({ nombre: "Cafés" }, true).nombre).toEqual({
      etiqueta: "Nombre",
      valorInicial: "Cafés",
    });
  });

  it("«Guardar», «Cancelar» (a la lista) y la vuelta a la lista son los textos aprobados", () => {
    const f = armarElFormularioDeSeccion(null, true);
    expect(f.guardar).toBe("Guardar");
    expect(f.cancelar).toEqual({ href: "/catalogo/secciones", texto: "Cancelar" });
    expect(f.volver).toEqual({ href: "/catalogo/secciones", etiqueta: "Volver a la lista" });
  });

  it("solo con permiso se puede guardar; todo lo que no sea exactamente true cierra", () => {
    expect(armarElFormularioDeSeccion(null, true).puedeGuardar).toBe(true);
    expect(armarElFormularioDeSeccion(null, false).puedeGuardar).toBe(false);
    expect(armarElFormularioDeSeccion(null, undefined).puedeGuardar).toBe(false);
  });

  it("usa el diccionario si se lo dan", () => {
    const f = armarElFormularioDeSeccion(null, true, { "catalogo.accion.guardar": "Listo" });
    expect(f.guardar).toBe("Listo");
  });
});

describe("sePuedeGuardarElNombre", () => {
  it("un nombre vacío o de solo blancos no se puede guardar", () => {
    expect(sePuedeGuardarElNombre("")).toBe(false);
    expect(sePuedeGuardarElNombre("   ")).toBe(false);
    expect(sePuedeGuardarElNombre("\t")).toBe(false);
  });

  it("un nombre con algo escrito sí (si es válido lo decide el servidor)", () => {
    expect(sePuedeGuardarElNombre("Cafés")).toBe(true);
    expect(sePuedeGuardarElNombre(" a ")).toBe(true);
  });
});

describe("«No ofrecer hoy» de una fila (0174)", () => {
  const PUEDE = { productoIds: new Set<string>(), hayLocal: true, puede: true };

  it("un producto que se ofrece: sin aviso, «No ofrecer hoy», y viaja con el nombre `no_ofrecer`", () => {
    expect(armarLaOfertaDeLaFila("p1", PUEDE)).toEqual({
      fuera: false,
      aviso: null,
      boton: "No ofrecer hoy",
      campo: "no_ofrecer",
      apagado: false,
    });
    expect(CAMPO_DE_NO_OFRECER).toBe("no_ofrecer");
  });

  it("un producto fuera de la carta: «No se ofrece hoy», «Volver a ofrecer», y viaja con el nombre `volver_a_ofrecer`", () => {
    expect(armarLaOfertaDeLaFila("p1", { ...PUEDE, productoIds: new Set(["p1"]) })).toEqual({
      fuera: true,
      aviso: "No se ofrece hoy",
      boton: "Volver a ofrecer",
      campo: "volver_a_ofrecer",
      apagado: false,
    });
    expect(CAMPO_DE_VOLVER_A_OFRECER).toBe("volver_a_ofrecer");
  });

  it("solo el producto tocado está fuera: los demás se ofrecen", () => {
    const fuera = { ...PUEDE, productoIds: new Set(["p2"]) };
    expect(armarLaOfertaDeLaFila("p1", fuera).fuera).toBe(false);
    expect(armarLaOfertaDeLaFila("p2", fuera).fuera).toBe(true);
  });

  it("sin permiso o sin un local con el que trabajar el botón sale apagado, no oculto (nunca se asume «todas»); con las dos cosas, activo", () => {
    expect(armarLaOfertaDeLaFila("p1", { ...PUEDE, puede: false }).apagado).toBe(true);
    expect(armarLaOfertaDeLaFila("p1", { ...PUEDE, hayLocal: false }).apagado).toBe(true);
    expect(armarLaOfertaDeLaFila("p1", { ...PUEDE, puede: false, hayLocal: false }).apagado).toBe(
      true,
    );
    expect(armarLaOfertaDeLaFila("p1", PUEDE).apagado).toBe(false);
  });

  it("un dato dudoso (no exactamente `true`) cierra", () => {
    const dudoso = { productoIds: new Set<string>(), hayLocal: "si", puede: 1 } as never;
    expect(armarLaOfertaDeLaFila("p1", dudoso).apagado).toBe(true);
  });

  it("armarUnaSeccion: sin la lectura de lo que está fuera, ningún producto lleva el botón; con ella, cada uno el suyo", () => {
    const dato: UnaSeccionDeLaPantalla = {
      seccion: { id: A, nombre: "Cafés", activa: true, version: 3 },
      productos: [
        { id: "p1", nombre: "Cortado", version: 4 },
        { id: "p2", nombre: "Espresso", version: 9 },
      ],
      siguiente: null,
    };
    expect(armarUnaSeccion(dato, true).productos.map((p) => p.oferta)).toEqual([null, null]);
    const armada = armarUnaSeccion(dato, true, {}, { ...PUEDE, productoIds: new Set(["p2"]) });
    expect(armada.productos.map((p) => p.oferta?.boton)).toEqual([
      "No ofrecer hoy",
      "Volver a ofrecer",
    ]);
  });
});
