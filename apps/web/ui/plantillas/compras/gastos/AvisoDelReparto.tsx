import { useId } from "react";
import type { ErrorPublico } from "../../../../../../src/capacidades/experiencia/respuesta";
import { ErrorDelDetalle } from "../../../patrones/ErrorDelDetalle";

/**
 * El rechazo del reparto, junto a lo que hay que corregir. Al rechazar «Guardar» recibe la vista y el foco (`PantallaDeNuevoGasto` lo busca por `data-aviso-del-reparto`); es un grupo nombrado por su propio texto,
 * así un lector de pantalla lo lee al enfocarlo.
 */
export function AvisoDelReparto({ error }: Readonly<{ error: ErrorPublico }>) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id} data-aviso-del-reparto tabIndex={-1}>
      <div id={id}>
        <ErrorDelDetalle error={error} />
      </div>
    </div>
  );
}
