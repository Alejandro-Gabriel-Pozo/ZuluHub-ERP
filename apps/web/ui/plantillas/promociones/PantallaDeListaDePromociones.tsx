import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";
import { Insignia } from "../../componentes/Insignia";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { FormularioDeEstadoDeSeccion } from "../catalogo/FormularioDeEstadoDeSeccion.cliente";
import estilos from "./PantallaDeListaDePromociones.module.css";
import type { FilaDePromocionArmada } from "./modelo-de-lista-de-promociones";
import type { textosDeLaListaDePromociones } from "./modelo-de-lista-de-promociones";

export type PropsDePantallaDeListaDePromociones = Readonly<{
  filas: readonly FilaDePromocionArmada[];
  /** Una acción de servidor por promoción (`cambiarElEstadoDeLaPromocionAccion` ya ligada a la promoción y al estado que se quiere), por el id de la promoción. */
  acciones: Readonly<Record<string, AccionDeFormulario>>;
  /** «Nueva promoción» (arriba de la lista): `null` si quien mira no puede crear (no se ofrece). */
  nueva: Readonly<{ href: string; texto: string }> | null;
  textos: ReturnType<typeof textosDeLaListaDePromociones>;
  /** El id de la promoción recién guardada, ya comprobado contra la lista: su fila sale resaltada. */
  resaltada?: string | null;
}>;

/**
 * La lista de promociones (maqueta aprobada el 15/12/2026, DEC-CAT-063): una fila por promoción con su nombre, su precio, cuántos lugares lleva, la marca «Desactivado» si lo está y el botón que
 * pide el estado contrario. No valida nada: el permiso lo decide el servidor y su rechazo sale debajo del botón con el patrón común. Repetir el envío no duplica ni deshace (la acción fija un
 * estado, no alterna). Sin estado ni hooks propios: es una página de servidor. El `h1` lo pone el armazón.
 */
export function PantallaDeListaDePromociones({
  filas,
  acciones,
  nueva,
  textos,
  resaltada = null,
}: PropsDePantallaDeListaDePromociones) {
  return (
    <div className={estilos["raiz"]}>
      {nueva === null ? null : (
        <div>
          <EnlaceDeAccion href={nueva.href}>{nueva.texto}</EnlaceDeAccion>
        </div>
      )}
      {filas.length === 0 ? (
        <p>{textos.vacia}</p>
      ) : (
        <div className={estilos["envoltorio"]}>
          <table className={estilos["tabla"]}>
            <thead>
              <tr>
                <th scope="col">{textos.nombre}</th>
                <th scope="col" className={estilos["numero"]}>
                  {textos.precio}
                </th>
                <th scope="col" className={estilos["numero"]}>
                  {textos.lugares}
                </th>
                <td />
              </tr>
            </thead>
            <tbody>
              {filas.map((f) => {
                const accion = acciones[f.id];
                return (
                  <tr key={f.id} data-resaltada={f.id === resaltada}>
                    <th scope="row">
                      <div className={estilos["nombre"]}>
                        <span>{f.nombre}</span>
                        {f.marca === null ? null : <Insignia tono="aviso">{f.marca}</Insignia>}
                      </div>
                    </th>
                    <td className={estilos["numero"]}>{f.precio}</td>
                    <td className={estilos["numero"]}>{f.lugares}</td>
                    <td>
                      <div className={estilos["acciones"]}>
                        {f.hrefDeEditar === null ? null : (
                          <EnlaceDeAccion href={f.hrefDeEditar}>{textos.editar}</EnlaceDeAccion>
                        )}
                        {accion === undefined ? null : (
                          <FormularioDeEstadoDeSeccion
                            texto={f.boton}
                            accion={accion}
                            apagado={!f.puede}
                          />
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
