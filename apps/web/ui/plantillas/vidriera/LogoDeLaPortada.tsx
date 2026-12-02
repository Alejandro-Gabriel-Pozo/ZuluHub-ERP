import { useState } from "react";
import type { VistaDeVidriera } from "../../../../../src/capacidades/experiencia/vidriera/vista";
import estilos from "./PlantillaLibro.module.css";

/** El logo del hotel sobre la portada: sin placa ni recuadro; si la imagen no llega, queda la inicial del nombre (nunca el ícono roto). */
export function LogoDeLaPortada({ vista }: Readonly<{ vista: VistaDeVidriera }>) {
  const [fallo, setFallo] = useState(false);
  const { logo, inicial } = vista.identidad;
  if (logo === null || fallo) {
    return inicial === "" ? null : (
      <span className={estilos["logo"]} aria-hidden="true" data-logo-inicial="">
        <span className={estilos["inicial"]}>{inicial}</span>
      </span>
    );
  }
  return (
    <span className={estilos["logo"]} aria-hidden="true">
      <img
        ref={(img) => {
          // Una imagen que ya falló antes de hidratar no dispara `onError`: se mira acá.
          if (img?.complete === true && img.naturalWidth === 0) setFallo(true);
        }}
        className={estilos["logoImagen"]}
        src={logo}
        alt=""
        data-logo=""
        onError={() => setFallo(true)}
      />
    </span>
  );
}
