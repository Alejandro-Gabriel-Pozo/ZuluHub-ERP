import { useEffect, useRef } from "react";
import type { TextosDeVidriera } from "../../../../../src/capacidades/experiencia/vidriera/textos";
import type { VistaDeGuia } from "../../../../../src/capacidades/experiencia/vidriera/vista";
import estilos from "./PlantillaLibro.module.css";
import { REGION_DESPLAZABLE } from "./RegionDesplazable";
import { useIndicadorDeHoja } from "./useIndicadorDeHoja";

/**
 * La guía de la carta (maqueta aprobada por el dueño el 02/12/2026, DEC-CAT-020; título y subtítulo, DEC-CAT-023): una página de solo lectura, una por empresa, que cubre el Libro debajo de la barra «← PORTAL». Muestra cada grupo
 * marcado «aparece en la guía» (Guarnición, Salsa…) con sus opciones y la descripción de cada una; la guía llega ya armada y ordenada (`VistaDeGuia`), esta pieza no ordena ni filtra. Al abrirse el título recibe el foco;
 * «Volver a la carta» cierra (la historia del navegador lo hace igual con «Atrás»). Con más contenido que pantalla se desplaza por dentro, con riel y degradé como el resto del Libro.
 */
export function GuiaDelLibro({
  guia,
  textos,
  alCerrar,
}: Readonly<{ guia: VistaDeGuia; textos: TextosDeVidriera; alCerrar: () => void }>) {
  const hoja = useRef<HTMLDivElement>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  const indicador = useIndicadorDeHoja(hoja);
  useEffect(() => {
    // Si la guía se abrió desde la tarjeta, al cerrarse el diálogo el navegador devuelve el foco al ítem (que ahora es inerte) y lo suelta en la página: se pide de nuevo en el cuadro siguiente.
    titulo.current?.focus({ preventScroll: true });
    const cuadro = requestAnimationFrame(() => {
      if (document.activeElement !== titulo.current) titulo.current?.focus({ preventScroll: true });
    });
    return () => {
      cancelAnimationFrame(cuadro);
    };
  }, []);
  return (
    <div className={estilos["guia"]} data-guia="">
      <div className={estilos["guiaCuerpo"]}>
        <div ref={hoja} className={estilos["guiaHoja"]} {...REGION_DESPLAZABLE}>
          <h2 ref={titulo} tabIndex={-1} className={estilos["guiaTitulo"]}>
            {textos.guiaTitulo}
          </h2>
          <p className={estilos["guiaSubtitulo"]}>{textos.guiaSubtitulo}</p>
          <div className={estilos["guiaColumnas"]}>
            {guia.grupos.map((grupo, g) => (
              <section key={grupo.titulo} aria-labelledby={`pd-guia-grupo-${g}`}>
                <h3 id={`pd-guia-grupo-${g}`} className={estilos["guiaGrupo"]}>
                  {grupo.titulo}
                </h3>
                <ul className={estilos["guiaOpciones"]}>
                  {grupo.opciones.map((opcion) => (
                    <li key={opcion.nombre}>
                      <p className={estilos["guiaNombre"]}>{opcion.nombre}</p>
                      <p className={estilos["descripcion"]}>{opcion.descripcion}</p>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </div>
        <div
          className={estilos["guiaRiel"]}
          data-activo={indicador.hayRiel ? "si" : "no"}
          aria-hidden="true"
        >
          <i style={{ top: `${indicador.pulgarInicio}%`, height: `${indicador.pulgarAlto}%` }} />
        </div>
        <div
          className={estilos["guiaDegrade"]}
          data-activo={indicador.hayMasAbajo ? "si" : "no"}
          aria-hidden="true"
        />
      </div>
      <div className={estilos["guiaBarra"]}>
        <button type="button" className={estilos["indiceBoton"]} onClick={alCerrar}>
          {textos.volver}
        </button>
      </div>
    </div>
  );
}
