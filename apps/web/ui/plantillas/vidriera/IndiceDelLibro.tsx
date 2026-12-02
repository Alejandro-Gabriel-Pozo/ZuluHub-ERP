import type { RefObject } from "react";
import type { TextosDeVidriera } from "../../../../../src/capacidades/experiencia/vidriera/textos";
import type { VistaDeSeccion } from "../../../../../src/capacidades/experiencia/vidriera/vista";
import estilos from "./PlantillaLibro.module.css";

/**
 * El índice del Libro: las secciones numeradas 01, 02… y, solo si la empresa tiene guía de opciones (`alAbrirGuia`), una fila más al final sin número que la abre (maqueta del 02/12/2026).
 * Sin guía el índice queda exactamente como antes.
 */
export function IndiceDelLibro({
  secciones,
  textos,
  alIrALaSeccion,
  alAbrirGuia,
  refDeLaFilaDeLaGuia,
}: Readonly<{
  secciones: readonly VistaDeSeccion[];
  textos: TextosDeVidriera;
  alIrALaSeccion: (indice: number) => void;
  alAbrirGuia?: () => void;
  refDeLaFilaDeLaGuia: RefObject<HTMLAnchorElement | null>;
}>) {
  return (
    <nav aria-labelledby="pd-libro-indice">
      <p id="pd-libro-indice" className={estilos["etiqueta"]}>
        {textos.libroIndice}
      </p>
      <h2 className={estilos["grande"]}>{textos.libroMenu}</h2>
      <ol className={estilos["listaDelIndice"]}>
        {secciones.map((s, i) => (
          <li key={s.id}>
            <a
              href={`#${s.id}`}
              className={estilos["enlaceDelIndice"]}
              onClick={(evento) => {
                evento.preventDefault();
                alIrALaSeccion(i);
              }}
            >
              <span className={estilos["numero"]}>{String(i + 1).padStart(2, "0")}</span>
              <span className={estilos["tituloDelIndice"]}>{s.nombre}</span>
            </a>
          </li>
        ))}
        {alAbrirGuia === undefined ? null : (
          <li className={estilos["filaDeLaGuia"]}>
            <a
              ref={refDeLaFilaDeLaGuia}
              href="#guia"
              className={estilos["enlaceDelIndice"]}
              onClick={(evento) => {
                evento.preventDefault();
                alAbrirGuia();
              }}
            >
              <span className={estilos["numero"]} aria-hidden="true">
                ◆
              </span>
              <span className={estilos["tituloDelIndice"]}>{textos.guiaTitulo}</span>
            </a>
          </li>
        )}
      </ol>
    </nav>
  );
}
