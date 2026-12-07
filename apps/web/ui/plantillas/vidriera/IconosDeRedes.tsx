import type { ClaveDeRed } from "../../../../../src/capacidades/experiencia/vidriera/redes";

/**
 * Los cuatro íconos de las redes de la barra del Libro, trazados a mano (maqueta v4 del Libro, dueño 01/12/2026): decorativos, porque el enlace lleva el nombre. Con `currentColor` y sin tamaño fijo en px: el
 * CSS del enlace los dimensiona.
 */
export function IconoDeRed({ red }: Readonly<{ red: ClaveDeRed }>) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" data-red={red}>
      {red === "instagram" ? (
        <>
          <rect x="3.5" y="3.5" width="17" height="17" rx="5" />
          <circle cx="12" cy="12" r="4" />
          <circle cx="17.2" cy="6.8" r="1" data-lleno="" />
        </>
      ) : null}
      {red === "whatsapp" ? (
        <>
          <path d="M4 20l1.2-4.1A8 8 0 1 1 8.2 19z" />
          <path
            d="M9.2 8.6c.3 2.8 2.6 5.1 5.5 5.6l1.1-1.3-1.9-1-.9.7c-.9-.4-1.6-1.1-2-2l.7-.9-1-1.9z"
            data-lleno=""
          />
        </>
      ) : null}
      {red === "ubicacion" ? (
        <>
          <path d="M12 21s-6.5-5.7-6.5-11a6.5 6.5 0 0 1 13 0c0 5.3-6.5 11-6.5 11z" />
          <circle cx="12" cy="10" r="2.4" />
        </>
      ) : null}
      {red === "facebook" ? (
        <path
          d="M14 8.5h2.3V5.2H14c-2.2 0-3.6 1.5-3.6 3.7v1.7H8.3V14h2.1v5.8h3.3V14h2.3l.5-3.4h-2.8V9.2c0-.5.3-.7.8-.7z"
          data-lleno=""
        />
      ) : null}
    </svg>
  );
}
