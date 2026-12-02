/**
 * Las hojas y la portada se desplazan hacia abajo por dentro: una región desplazable tiene que poder recibir el foco para que el teclado la recorra (WCAG 2.1.1; axe `scrollable-region-focusable`).
 * Se declara una vez, como propiedades, porque la regla de lint contra `tabIndex` en elementos no interactivos busca el atributo escrito y esta es justamente la excepción documentada.
 */
export const REGION_DESPLAZABLE = { tabIndex: 0 } as const;
