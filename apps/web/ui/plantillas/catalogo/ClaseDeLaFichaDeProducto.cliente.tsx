"use client";

import { Boton } from "../../componentes/Boton.cliente";
import { BotonDeEnvio } from "../../patrones/BotonDeEnvio.cliente";
import {
  FormularioDeAccion,
  type AccionDeFormulario,
} from "../../patrones/FormularioDeAccion.cliente";
import type { ClaseDeProductoArmada } from "./modelo-de-clase-de-producto";

export type PropsDeClaseDeLaFichaDeProducto = Readonly<{
  clase: ClaseDeProductoArmada;
  /** `cambiarLaClaseDelProductoAccion` con el producto, la clase que se quiere y la versión que se vio ya ligados (`bind`): ninguno viaja en un campo. */
  accion: AccionDeFormulario;
}>;

/**
 * «Cambiar clase» de un producto, de su ficha (vendible <-> reventa): un botón que pide la clase contraria. No valida nada: el permiso y las condiciones (que nada esté atado al producto) los decide el
 * servidor, y su motivo sale debajo del botón con el patrón común. Mientras envía no se puede volver a tocar; repetirlo no duplica ni deshace (la acción fija una clase, no alterna). Sin permiso el botón
 * sale apagado.
 */
export function ClaseDeLaFichaDeProducto({ clase, accion }: PropsDeClaseDeLaFichaDeProducto) {
  return (
    <FormularioDeAccion
      // Con otra clase, otra acción: la clave renueva el formulario (y descarta el error de la acción anterior).
      key={clase.claseNueva}
      accion={accion}
    >
      {clase.puede ? (
        <BotonDeEnvio variante="secundaria">{clase.boton}</BotonDeEnvio>
      ) : (
        <Boton variante="secundaria" deshabilitado>
          {clase.boton}
        </Boton>
      )}
    </FormularioDeAccion>
  );
}
