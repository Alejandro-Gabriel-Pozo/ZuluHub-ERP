"use client";

import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { VentanaDeReservas } from "./VentanaDeReservas.cliente";
import type { FichaDelTitular } from "./vista-de-la-reserva";

/** «Vincular cliente» con la ficha que ya tiene el documento del titular: la ventana pregunta con su nombre y confirma. No se deshace; repetirlo no escribe de nuevo. */
export function VentanaDeVincularLaFicha({
  ficha,
  accion,
}: Readonly<{
  ficha: Extract<FichaDelTitular, { tipo: "VINCULAR" }>;
  /** Ya ligada a la reserva y a la ficha. */
  accion: AccionDeFormulario;
}>) {
  return (
    <VentanaDeReservas
      abrir={ficha.vincular}
      titulo={ficha.vincular}
      accion={accion}
      confirmar={ficha.vincular}
      cancelar={ficha.volver}
      cerrar={ficha.cerrar}
      completo
    >
      <p>{ficha.pregunta}</p>
    </VentanaDeReservas>
  );
}
