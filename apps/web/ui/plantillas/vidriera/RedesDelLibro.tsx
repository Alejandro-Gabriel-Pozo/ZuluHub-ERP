import type { ClaveDeRed } from "../../../../../src/capacidades/experiencia/vidriera/redes";
import type { TextosDeVidriera } from "../../../../../src/capacidades/experiencia/vidriera/textos";
import { IconoDeRed } from "./IconosDeRedes";
import estilos from "./PlantillaLibro.module.css";

/**
 * La fila de redes de la barra del Libro, centrada y con una línea fina arriba (maqueta v4): un ícono por cada red que tiene link, que abre afuera sin pasar el origen (`noopener noreferrer`). El nombre de
 * cada enlace es el de la red (lo lee el lector de pantalla; el ícono es decorativo). Sin ninguna red no dibuja nada.
 */
export function RedesDelLibro({
  redes,
  textos,
}: Readonly<{
  redes: readonly Readonly<{ red: ClaveDeRed; href: string }>[];
  textos: TextosDeVidriera;
}>) {
  if (redes.length === 0) return null;
  const nombres: Record<ClaveDeRed, string> = {
    instagram: textos.libroRedInstagram,
    whatsapp: textos.libroRedWhatsapp,
    ubicacion: textos.libroRedUbicacion,
    facebook: textos.libroRedFacebook,
  };
  return (
    <div className={estilos["redes"]}>
      {redes.map(({ red, href }) => (
        <a
          key={red}
          className={estilos["red"]}
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={nombres[red]}
        >
          <IconoDeRed red={red} />
        </a>
      ))}
    </div>
  );
}
