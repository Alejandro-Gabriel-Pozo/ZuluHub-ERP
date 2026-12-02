import type { ProductoPublicado } from "../../../puertos/vidriera-publica";

export type VistaDeOpcionDeGuia = Readonly<{ nombre: string; descripcion: string }>;
export type VistaDeGrupoDeGuia = Readonly<{
  titulo: string;
  opciones: readonly VistaDeOpcionDeGuia[];
}>;
export type VistaDeGuia = Readonly<{ grupos: readonly VistaDeGrupoDeGuia[] }>;

const ORDEN = new Intl.Collator("es-AR");

/**
 * La guía de opciones de la carta (dueño, 02/12/2026): una por empresa. Junta las opciones CON descripción de todos los
 * platos (obligatorios y adicionales; los tamaños no llevan), las agrupa por el título del grupo, no repite una opción
 * compartida entre platos (la primera descripción manda) y ordena grupos y opciones en es-AR. Sin descripciones, sin guía.
 */
export function guiaDeLaCarta(productos: readonly ProductoPublicado[]): VistaDeGuia {
  const porTitulo = new Map<string, Map<string, string>>();
  for (const producto of productos) {
    for (const grupo of [...producto.obligatorios, ...producto.adicionales]) {
      const titulo = grupo.titulo.trim();
      if (titulo === "") continue;
      for (const opcion of grupo.opciones) {
        const nombre = opcion.nombre.trim();
        const descripcion = opcion.descripcion?.trim() ?? "";
        if (nombre === "" || descripcion === "") continue;
        const opciones = porTitulo.get(titulo) ?? new Map<string, string>();
        if (!opciones.has(nombre)) opciones.set(nombre, descripcion);
        porTitulo.set(titulo, opciones);
      }
    }
  }
  const grupos: VistaDeGrupoDeGuia[] = [...porTitulo.entries()]
    .sort(([a], [b]) => ORDEN.compare(a, b))
    .map(([titulo, opciones]) => ({
      titulo,
      opciones: [...opciones.entries()]
        .sort(([a], [b]) => ORDEN.compare(a, b))
        .map(([nombre, descripcion]) => ({ nombre, descripcion })),
    }));
  return { grupos };
}
