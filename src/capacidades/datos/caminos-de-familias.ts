import type { DefinicionDeCamino } from "./tipos-de-caminos";

/**
 * Los caminos de «Nueva familia» y «Renombrar» una familia de productos (ver `caminos.ts`), en su propio archivo para que `caminos-de-productos.ts` no pase el tope de líneas por archivo: solo cambia la
 * ubicación. Un camino no puede estar en dos fragmentos (lo comprueba `test/arquitectura/datos-por-modulo.test.ts`).
 */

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
} as const satisfies Readonly<Record<string, DefinicionDeCamino>>;
