import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import { RUTA_DE_FAMILIAS, rutaDeLaFamilia } from "./modelo-de-familias";

/**
 * El modelo de vista del nombre de una familia de productos (el mismo formulario del alta y de «Renombrar», igual que el de las secciones de la carta): el nombre, «Cancelar» y «Guardar»,
 * y NADA más. Puro: sin React ni servidor. Los textos son los ya aprobados de Catálogo («Nombre», «Guardar», «Cancelar» y el «Volver a la lista» de la barra). «Cancelar» y ‹ vuelven a donde
 * se estaba: a la lista si es una familia nueva, a la ficha si se renombra. «Guardar» sale apagado sin permiso (la ayuda; el guard decide).
 */

export type FormularioDeNombreDeFamiliaArmado = Readonly<{
  nombre: Readonly<{ etiqueta: string; valorInicial: string }>;
  guardar: string;
  cancelar: Readonly<{ href: string; texto: string }>;
  volver: Readonly<{ href: string; etiqueta: string }>;
  /** Si el servidor deja guardar hoy: si no, «Guardar» sale apagado (solo una ayuda: el guard decide). */
  puedeGuardar: boolean;
}>;

/** El formulario del nombre: vacío para una familia nueva, con el nombre actual para renombrar. */
export function armarElFormularioDeNombreDeFamilia(
  familia: Readonly<{ id: string; nombre: string }> | null,
  puedeEditar: boolean | undefined,
  d: DiccionarioResuelto = {},
): FormularioDeNombreDeFamiliaArmado {
  const vuelta = familia === null ? RUTA_DE_FAMILIAS : rutaDeLaFamilia(familia.id);
  return {
    nombre: {
      etiqueta: texto(d, "catalogo.dato.nombre"),
      valorInicial: familia === null ? "" : familia.nombre,
    },
    guardar: texto(d, "catalogo.accion.guardar"),
    cancelar: { href: vuelta, texto: texto(d, "catalogo.accion.cancelar") },
    volver: { href: vuelta, etiqueta: texto(d, "catalogo.seccion.volver_a_la_lista") },
    puedeGuardar: puedeEditar === true,
  };
}
