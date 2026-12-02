import type { VistaDeRedes } from "./vista";

/**
 * Las redes de la barra del Libro, en el orden en que se ven (maqueta v4, dueño 01/12/2026): Instagram, WhatsApp, ubicación y Facebook. Una sola lista para la vista, la pantalla y las pruebas.
 */
export const CLAVES_DE_REDES = ["instagram", "whatsapp", "ubicacion", "facebook"] as const;
export type ClaveDeRed = (typeof CLAVES_DE_REDES)[number];

/**
 * Las redes que se dibujan: solo las que tienen link, en el orden de siempre. Un link que no es `https://` no se dibuja (lista de permitidos: la vista debería traerlos ya validados, pero un dato que
 * llegó mal no puede convertirse en un `javascript:` en la página).
 */
export function redesConLink(
  redes: VistaDeRedes,
): readonly Readonly<{ red: ClaveDeRed; href: string }>[] {
  return CLAVES_DE_REDES.flatMap((red) => {
    const href = redes[red];
    return href !== null && href.startsWith("https://") ? [{ red, href }] : [];
  });
}
