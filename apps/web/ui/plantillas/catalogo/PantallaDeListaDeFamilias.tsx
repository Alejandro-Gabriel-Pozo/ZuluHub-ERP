import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";
import { Insignia } from "../../componentes/Insignia";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { FormularioDeEstadoDeSeccion } from "./FormularioDeEstadoDeSeccion.cliente";
import estilos from "./PantallaDeListaDeFamilias.module.css";
import type { FilaDeFamiliaArmada } from "./modelo-de-familias";

export type PropsDePantallaDeListaDeFamilias = Readonly<{
  filas: readonly FilaDeFamiliaArmada[];
  /** Una acción de servidor por familia (`cambiarElEstadoDeLaFamiliaAccion` ya ligada a la familia, la versión que se vio y el estado que se quiere), por el id de la familia. */
  acciones: Readonly<Record<string, AccionDeFormulario>>;
  /** «Nueva familia» (al final, como el pie de «Secciones»): `null` si quien mira no puede editar productos (no se ofrece). */
  nueva: Readonly<{ href: string; texto: string }> | null;
}>;

/**
 * La lista de familias de productos (maqueta `familias.html`, vista «Lista»): una fila por familia con su nombre, cuántos productos tiene, la marca «Desactivado» si lo está y el botón que pide el
 * estado contrario. No valida nada: el permiso y la versión los decide el servidor y su rechazo sale debajo del botón con el patrón común. Repetir el envío no duplica ni deshace (la acción fija un
 * estado, no alterna). El botón es el mismo componente que usa «Secciones» para desactivar y reactivar (una regla, un lugar). Sin estado ni hooks propios: es una página de servidor. El `h1` lo pone el armazón.
 */
export function PantallaDeListaDeFamilias({
  filas,
  acciones,
  nueva,
}: PropsDePantallaDeListaDeFamilias) {
  return (
    <div className={estilos["raiz"]}>
      <ul className={estilos["lista"]}>
        {filas.map((f) => {
          const accion = acciones[f.id];
          return (
            <li key={f.id} className={estilos["fila"]}>
              <div className={estilos["datos"]}>
                <a className={estilos["nombre"]} href={f.href}>
                  {f.nombre}
                </a>
                <span className={estilos["detalle"]}>{f.productos}</span>
                {f.marca === null ? null : <Insignia tono="aviso">{f.marca}</Insignia>}
              </div>
              {accion === undefined ? null : (
                <FormularioDeEstadoDeSeccion texto={f.boton} accion={accion} apagado={!f.puede} />
              )}
            </li>
          );
        })}
      </ul>
      {nueva === null ? null : (
        <div>
          <EnlaceDeAccion href={nueva.href}>{nueva.texto}</EnlaceDeAccion>
        </div>
      )}
    </div>
  );
}
