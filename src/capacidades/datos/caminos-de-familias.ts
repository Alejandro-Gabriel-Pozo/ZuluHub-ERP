import type { DefinicionDeCamino } from "./tipos-de-caminos";

/**
 * Los caminos de «Nueva familia» y «Renombrar» una familia de productos (ver `caminos.ts`), en su propio archivo para que `caminos-de-productos.ts` no pase el tope de líneas por archivo: solo cambia la
 * ubicación. Un camino no puede estar en dos fragmentos (lo comprueba `test/arquitectura/datos-por-modulo.test.ts`).
 */

const FORMULARIO_DE_NOMBRE_EN_LA_FAMILIA =
  "apps/web/ui/plantillas/catalogo/FormularioDeNombreEnLaFamilia.cliente.tsx";
const FORMULARIO_DE_NOMBRE_DE_FAMILIA =
  "apps/web/ui/plantillas/catalogo/FormularioDeNombreDeFamilia.cliente.tsx";

export const CAMINOS_DE_FAMILIAS = {
  // El nombre es el único dato, para crear y para renombrar (el mismo formulario). Los errores con campo son «Falta el nombre» y «Ya existe una familia con ese nombre»; todo otro rechazo (versión vieja,
  // nombre inválido, sin permiso) es el genérico. La clave de creación y la familia con su versión las fija la página: no son campos.
  "crear-familia-de-productos": {
    funcion: "Crear una familia de productos de la empresa",
    pantallas: [FORMULARIO_DE_NOMBRE_DE_FAMILIA],
    pasos: [{ id: "nombre-de-la-familia", campos: { nombre: "nombre-de-familia" } }],
    deriva: [],
    accion: { clave: "productos.editar", requiere: ["nombre-de-familia"], admite: [] },
    camposDeError: ["nombre"],
  },
  "renombrar-familia-de-productos": {
    funcion: "Renombrar una familia de productos de la empresa",
    pantallas: [FORMULARIO_DE_NOMBRE_DE_FAMILIA],
    pasos: [{ id: "nombre-de-la-familia", campos: { nombre: "nombre-de-familia" } }],
    deriva: [],
    accion: { clave: "productos.editar", requiere: ["nombre-de-familia"], admite: [] },
    camposDeError: ["nombre"],
  },
  // FAM-1: el nombre de un producto dentro de la familia, desde la ficha. El único error con campo es «Ya hay un producto con ese nombre en esta familia»; todo otro rechazo es el genérico. La familia, el producto
  // y la versión los fija la página con `bind`: no son campos.
  "poner-nombre-en-la-familia": {
    funcion: "Poner, cambiar o quitar el nombre de un producto dentro de su familia",
    pantallas: [FORMULARIO_DE_NOMBRE_EN_LA_FAMILIA],
    pasos: [{ id: "nombre-en-la-familia", campos: { nombreEnLaFamilia: "nombre-en-la-familia" } }],
    deriva: [],
    accion: { clave: "productos.editar", requiere: ["nombre-en-la-familia"], admite: [] },
    camposDeError: ["nombreEnLaFamilia"],
  },
} as const satisfies Readonly<Record<string, DefinicionDeCamino>>;
