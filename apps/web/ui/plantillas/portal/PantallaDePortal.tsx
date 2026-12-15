import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { DireccionDeLaCarta } from "../carta/DireccionDeLaCarta.cliente";
import { FormularioDePortal } from "./FormularioDePortal.cliente";
import estilos from "./PantallaDePortal.module.css";
import type { PortalArmado } from "./modelo-de-portal";

export type PropsDePantallaDePortal = Readonly<{
  portal: PortalArmado;
  /** Guardar el aspecto, ya ligada al portal (o a su clave de creación) y a la versión que se vio. */
  accionDeGuardar: AccionDeFormulario;
}>;

/** «Portal» de la empresa (maqueta `portal-de-la-empresa.html`): el aspecto del portal. Sin textos propios: todos llegan resueltos. El `h1` lo pone el armazón. */
export function PantallaDePortal({ portal, accionDeGuardar }: PropsDePantallaDePortal) {
  return (
    <div className={estilos["raiz"]}>
      <FormularioDePortal formulario={portal.formulario} accion={accionDeGuardar} />
      {portal.direccion === null ? null : (
        <DireccionDeLaCarta direccion={portal.direccion} archivo="qr-del-portal.png" />
      )}
    </div>
  );
}
