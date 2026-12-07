import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";
import { Insignia } from "../../componentes/Insignia";
import { BotonDeEnvio } from "../../patrones/BotonDeEnvio.cliente";
import {
  FormularioDeAccion,
  type AccionDeFormulario,
} from "../../patrones/FormularioDeAccion.cliente";
import type { CambioDeEstadoDeFila, ListaDeSucursalesArmada } from "./modelo-de-sucursales";
import estilos from "./PantallaDeSucursales.module.css";

export type PropsDePantallaDeListaDeSucursales = Readonly<{
  lista: ListaDeSucursalesArmada;
  /** La acción de servidor de una fila con su id ya ligado (`.bind`): el id no viaja en el formulario. */
  accionDe: (cambio: CambioDeEstadoDeFila, sucursalId: string) => AccionDeFormulario;
}>;

/**
 * «Sucursales»: las sucursales de la empresa, una por fila con su nombre; las desactivadas van al final con «Desactivado». «Nueva sucursal» (arriba), «Desactivar» y «Reactivar» solo si quien mira puede (`null` no se dibuja).
 * Cada botón es un formulario de un solo botón: mientras envía no se vuelve a tocar y, si el servidor rechaza, el genérico sale debajo. Repetirlo es seguro en el servidor. Sin estado ni hooks: es una página de servidor.
 */
export function PantallaDeListaDeSucursales({
  lista,
  accionDe,
}: PropsDePantallaDeListaDeSucursales) {
  return (
    <div className={estilos["cuerpo"]}>
      {lista.nuevo === null ? null : (
        <div className={estilos["botones"]}>
          <EnlaceDeAccion href={lista.nuevo.href}>{lista.nuevo.texto}</EnlaceDeAccion>
        </div>
      )}
      <ul className={estilos["lista"]}>
        {lista.filas.map((f) => (
          <li key={f.id} className={estilos["fila"]}>
            <span className={estilos["nombre"]}>{f.nombre}</span>
            {f.estado === null ? null : <Insignia tono="neutro">{f.estado}</Insignia>}
            {f.accion === null ? null : (
              <FormularioDeAccion accion={accionDe(f.accion.cambio, f.id)}>
                <BotonDeEnvio variante="secundaria">{f.accion.texto}</BotonDeEnvio>
              </FormularioDeAccion>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
