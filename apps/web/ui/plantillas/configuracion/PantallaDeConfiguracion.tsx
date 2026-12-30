import { Boton } from "../../componentes/Boton.cliente";
import { Insignia } from "../../componentes/Insignia";
import { BotonDeEnvio } from "../../patrones/BotonDeEnvio.cliente";
import {
  FormularioDeAccion,
  type AccionDeFormulario,
} from "../../patrones/FormularioDeAccion.cliente";
import { Texto } from "../../primitivas/Texto";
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
            // La clave cambia con el número: tras cambiarla, el formulario arranca limpio.
            <FormularioDeAccion key={f.cambio.numeroVisto} accion={f.accion}>
              <BotonDeEnvio variante={f.encendida ? "secundaria" : "primaria"}>
                {f.boton}
              </BotonDeEnvio>
            </FormularioDeAccion>
          )}
        </li>
      ))}
    </ul>
  );
}
