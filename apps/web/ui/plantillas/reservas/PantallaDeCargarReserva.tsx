import type { ReactNode } from "react";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { FormularioDeCargarReserva } from "./FormularioDeCargarReserva.cliente";
import type { FormularioDeReservaArmado } from "./modelo-de-cargar-reserva";
import estilos from "./Reservas.module.css";

/**
 * «Cargar reserva» (maqueta v1, DEC-RES-043): un formulario que crea UNA reserva con varias habitaciones. Sin la oferta o sin una habitación que admita algún armado activo (`formulario` en `null`)
 * no dibuja el formulario: queda el error que armó la página, si lo hay. La acción ya viene ligada con el id de la reserva y el de cada estadía (la página los crea por vista). El `h1` lo pone
 * el armazón. Sin textos propios: todos llegan resueltos.
 */
export function PantallaDeCargarReserva({
  formulario,
  accion,
  error,
}: Readonly<{
  formulario: FormularioDeReservaArmado | null;
  accion: AccionDeFormulario;
  error?: ReactNode;
}>) {
  return (
    <div className={estilos["raiz"]}>
      {error ?? null}
      {formulario === null ? null : (
        <FormularioDeCargarReserva formulario={formulario} accion={accion} />
      )}
    </div>
  );
}
