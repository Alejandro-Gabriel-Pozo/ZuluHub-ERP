import type { ProductoPublicado } from "../../../puertos/vidriera-publica";

export type VistaDeOpcionDeGuia = Readonly<{ nombre: string; descripcion: string }>;
export type VistaDeGrupoDeGuia = Readonly<{
  titulo: string;
  opciones: readonly VistaDeOpcionDeGuia[];
}>;
export type VistaDeGuia = Readonly<{ grupos: readonly VistaDeGrupoDeGuia[] }>;

const ORDEN = new Intl.Collator("es-AR");

/**
 * La guía de la carta (dueño, 02/12/2026): una por empresa. Se arma SOLO con los grupos que el comerciante marcó «aparece en la guía» (todo nace cerrado: un grupo sin la
 * marca no entra aunque sus opciones tengan descripción; los tamaños nunca se marcan). De esos grupos junta las opciones CON descripción de todos los platos (obligatorios y
 * adicionales), las agrupa por el título del grupo, no repite una opción compartida entre platos (la primera descripción manda) y ordena grupos y opciones en es-AR. Sin
 * contenido, sin guía.
 */
export function guiaDeLaCarta(productos: readonly ProductoPublicado[]): VistaDeGuia {
  const porTitulo = new Map<string, Map<string, string>>();
  for (const producto of productos) {
    for (const grupo of [...producto.obligatorios, ...producto.adicionales]) {
      if (grupo.enGuia !== true) continue;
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
