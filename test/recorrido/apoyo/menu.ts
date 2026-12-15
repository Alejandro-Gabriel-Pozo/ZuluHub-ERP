import type { Locator, Page } from "playwright";

/** El nombre accesible del menú lateral y del botón que lo abre (el texto aprobado `navegacion.etiqueta`). */
const NOMBRE_DEL_MENU = "Navegación principal";

/**
 * Abre el menú lateral con su botón (como la persona) si está cerrado, y devuelve su navegación. El menú ya no está siempre a la vista: cerrado, no está en el árbol de
 * accesibilidad ni se puede tocar, así que todo recorrido que llega a una pantalla «por el menú» empieza por acá.
 */
export async function abrirElMenuLateral(pagina: Page): Promise<Locator> {
  const boton = pagina.getByRole("button", { name: NOMBRE_DEL_MENU });
  if ((await boton.getAttribute("aria-expanded")) !== "true") await boton.click();
  const menu = pagina.getByRole("navigation", { name: NOMBRE_DEL_MENU });
  await menu.waitFor();
  return menu;
}

/**
 * Abre el menú y, dentro de él, el área pedida si no está abierta (la del área de la pantalla actual ya viene abierta: tocarla la cerraría). Devuelve el menú.
 * Las áreas se abren de a una: abrir esta cierra cualquier otra.
 */
export async function abrirAreaDelMenu(pagina: Page, area: string): Promise<Locator> {
  const menu = await abrirElMenuLateral(pagina);
  const boton = menu.getByRole("button", { name: area, exact: true });
  if ((await boton.getAttribute("aria-expanded")) !== "true") await boton.click();
  return menu;
}
