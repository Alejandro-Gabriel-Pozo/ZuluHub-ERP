import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";
import { FormularioDeRolDeUsuario } from "../roles/FormularioDeRolDeUsuario.cliente";
import type { EditorDeRolDeUsuarioArmado } from "../roles/modelo-de-roles";
import { Insignia } from "../../componentes/Insignia";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import {
  ConfirmacionDeDesactivar,
  type PropsDeConfirmacionDeDesactivar,
} from "./ConfirmacionDeDesactivar.cliente";
import { FormularioDeNombreDeUsuario } from "./FormularioDeNombreDeUsuario.cliente";
import { FormularioDeSucursalesDeUsuario } from "./FormularioDeSucursalesDeUsuario.cliente";
import type {
  EditorDeNombreArmado,
  EditorDeSucursalesArmado,
  FichaDeUsuarioArmada,
} from "./modelo-de-usuarios";
import estilos from "./PantallaDeUsuarios.module.css";

export type PropsDePantallaDeFichaDeUsuario = Readonly<{
  ficha: FichaDeUsuarioArmada;
  /** La acción de desactivar con el id ya ligado; solo se usa si la ficha ofrece «Desactivar». */
  desactivar?: PropsDeConfirmacionDeDesactivar["accion"];
  /**
   * El campo «Nombre para mostrar» de una persona activa, con la acción de guardar ya ligada a su persona y versión. `null` (o sin él): desactivada o quien mira no puede editarlo.
   */
  nombre?: Readonly<{ editor: EditorDeNombreArmado; accion: AccionDeFormulario }> | null;
  /**
   * El bloque «Sucursales» de un empleado activo, con la acción de guardar ya ligada a su persona. `null` (o sin él): la ficha no dice nada de sucursales (gerente, administrador, desactivado
   * o quien mira no puede asignarlas).
   */
  sucursales?: Readonly<{ editor: EditorDeSucursalesArmado; accion: AccionDeFormulario }> | null;
  /**
   * El bloque «Rol» (solo el gerente, y no sobre el gerente): el selector con los roles asignables y la acción de guardar ya ligada a su persona. `null` (o sin él): la ficha no ofrece cambiar el rol.
   */
  rol?: Readonly<{ editor: EditorDeRolDeUsuarioArmado; accion: AccionDeFormulario }> | null;
}>;

/**
 * La ficha de una persona (maqueta `usuarios.html`, `vUsuario`): el email es el título de la pantalla (lo pone la página) y debajo van el rol y el estado. Un empleado activo suma el bloque «Sucursales»
 * con «Guardar» (tramo U4). Al pie, «Desactivar» (con su confirmación, tramo U3) solo si el modelo la ofrece (activa, no es el gerente, no es quien mira y quien mira tiene el permiso); «Reactivar» (parte B) es un enlace al formulario de invitar, solo en una persona desactivada
 * y solo si el modelo lo ofrece (quien mira puede invitar). El estado se dice con texto en su insignia. Es una página de servidor: lo interactivo está en `ConfirmacionDeDesactivar.cliente.tsx` y `FormularioDeSucursalesDeUsuario.cliente.tsx`.
 */
export function PantallaDeFichaDeUsuario({
  ficha,
  desactivar,
  nombre = null,
  sucursales = null,
  rol = null,
}: PropsDePantallaDeFichaDeUsuario) {
  return (
    <div className={estilos["cuerpo"]}>
      <dl className={estilos["datos"]}>
        {ficha.renglones.map((r) => (
          <div key={r.rotulo} className={estilos["dato"]}>
            <dt>{r.rotulo}</dt>
            <dd>
              {r.insignia === null ? (
                r.valor
              ) : (
                <Insignia tono={r.insignia.tono}>{r.insignia.texto}</Insignia>
              )}
            </dd>
          </div>
        ))}
        {/* El nombre GUARDADO: el campo de abajo conserva lo escrito, así que tras «otra persona cambió los datos» acá se ve qué quedó. Sin nombre, sin fila. */}
        {nombre === null || nombre.editor.valorInicial === "" ? null : (
          <div className={estilos["dato"]}>
            <dt>{nombre.editor.rotulo}</dt>
            <dd>{nombre.editor.valorInicial}</dd>
          </div>
        )}
      </dl>
      {rol === null ? null : (
        <FormularioDeRolDeUsuario
          // Al cambiar el rol guardado el bloque arranca de nuevo con lo que dice el servidor.
          key={rol.editor.valorInicial}
          accion={rol.accion}
          editor={rol.editor}
        />
      )}
      {sucursales === null ? null : (
        <FormularioDeSucursalesDeUsuario
          // Al cambiar lo guardado (lo propio o lo de otra persona) el bloque arranca de nuevo con lo que dice el servidor.
          key={sucursales.editor.opciones
            .filter((o) => o.marcada)
            .map((o) => o.id)
            .join("|")}
          accion={sucursales.accion}
          editor={sucursales.editor}
          variante={rol === null ? "primaria" : "secundaria"}
        />
      )}
      {nombre === null ? null : (
        <FormularioDeNombreDeUsuario
          accion={nombre.accion}
          editor={nombre.editor}
          variante={rol === null && sucursales === null ? "primaria" : "secundaria"}
        />
      )}
      {ficha.desactivar === null || desactivar === undefined ? null : (
        <div className={estilos["acciones"]}>
          <ConfirmacionDeDesactivar accion={desactivar} textos={ficha.desactivar} />
        </div>
      )}
      {ficha.reactivar === null ? null : (
        <div className={estilos["acciones"]}>
          <EnlaceDeAccion
            href={ficha.reactivar.href}
            variante={rol === null && sucursales === null ? "primaria" : "secundaria"}
          >
            {ficha.reactivar.texto}
          </EnlaceDeAccion>
        </div>
      )}
    </div>
  );
}
