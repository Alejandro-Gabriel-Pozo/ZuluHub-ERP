/**
 * Llena los marcadores `{nombre}` de un texto ya resuelto (por ejemplo «{n} de {m}»). Vive aparte, sin importar el catálogo de textos, para que el componente de cliente lo use sin
 * cargarlo: el servidor resuelve el texto (con la marca del cliente) y le pasa a la pantalla SOLO texto, porque una función no cruza de un componente de servidor a uno de cliente.
 * Un marcador sin valor queda a la vista (`{m}`), como en `texto()`. Chequeo: `test/web/textos-de-promocion.test.ts`.
 */
export const llenarMarcadores = (
  plantilla: string,
  valores: Readonly<Record<string, string | number>>,
): string =>
  plantilla.replace(/\{([a-z]+)\}/g, (marcador: string, nombre: string) =>
    Object.hasOwn(valores, nombre) ? String(valores[nombre]) : marcador,
  );
