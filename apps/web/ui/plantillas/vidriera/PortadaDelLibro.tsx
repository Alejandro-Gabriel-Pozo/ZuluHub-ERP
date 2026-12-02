import type { TextosDeVidriera } from "../../../../../src/capacidades/experiencia/vidriera/textos";
import type { VistaDeVidriera } from "../../../../../src/capacidades/experiencia/vidriera/vista";
import { LogoDeLaPortada } from "./LogoDeLaPortada";
import estilos from "./PlantillaLibro.module.css";
import { REGION_DESPLAZABLE } from "./RegionDesplazable";

/** El contenido de la portada del Libro: imagen a pantalla completa, velo y, encima, logo, rubro, nombre, lugar y la invitación a deslizar. */
export function PortadaDelLibro({
  vista,
  textos,
}: Readonly<{ vista: VistaDeVidriera; textos: TextosDeVidriera }>) {
  return (
    <>
      {vista.portada === null ? null : (
        <img className={estilos["fondo"]} src={vista.portada} alt="" data-portada="" />
      )}
      <div className={estilos["velo"]} aria-hidden="true" />
      <div className={estilos["centro"]} {...REGION_DESPLAZABLE}>
        <div className={estilos["centrado"]}>
          <LogoDeLaPortada vista={vista} />
          {vista.rubro === null ? null : <p className={estilos["rubro"]}>{vista.rubro}</p>}
          <h1 className={estilos["nombre"]}>{vista.nombre}</h1>
          {vista.lugar === null ? null : <p className={estilos["lugar"]}>{vista.lugar}</p>}
          <p className={estilos["separador"]} aria-hidden="true">
            <i />
            <b>◆</b>
            <i />
          </p>
          <p className={estilos["desliza"]}>{vista.mensajeDePortada ?? textos.libroDesliza}</p>
        </div>
      </div>
    </>
  );
}
