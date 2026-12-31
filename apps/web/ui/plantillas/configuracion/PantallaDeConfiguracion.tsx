import { Insignia } from "../../componentes/Insignia";
import { Boton } from "../../componentes/Boton.cliente";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { Texto } from "../../primitivas/Texto";
import { CambioDeFuncion } from "./CambioDeFuncion.cliente";
import type { FuncionArmada } from "./modelo-de-configuracion";
import estilos from "./PantallaDeConfiguracion.module.css";

/** «Configuración»: una tarjeta por función, con cómo está y el botón para cambiarla. */
export function PantallaDeConfiguracion({
  funciones,
}: Readonly<{ funciones: readonly (FuncionArmada & Readonly<{ accion: AccionDeFormulario }>)[] }>) {
  return (
    <ul className={estilos["lista"]}>
      {funciones.map((f) => (
        <li key={f.clave} className={estilos["funcion"]}>
          <div className={estilos["cabecera"]}>
            <h2 className={estilos["titulo"]}>{f.titulo}</h2>
            <Insignia tono={f.encendida ? "exito" : "neutro"}>{f.estado}</Insignia>
          </div>
          {f.nota === null ? null : <Texto variante="suave">{f.nota}</Texto>}
          {f.bloqueada ? (
            <Boton deshabilitado>{f.boton}</Boton>
          ) : (
            <CambioDeFuncion
              accion={f.accion}
              numero={f.cambio.numeroVisto}
              boton={f.boton}
              encendida={f.encendida}
            />
          )}
        </li>
      ))}
    </ul>
  );
}
