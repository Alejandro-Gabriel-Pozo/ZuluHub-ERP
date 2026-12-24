"use client";

import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { Texto } from "../../primitivas/Texto";
import estilos from "./Reserva.module.css";
import { VentanaDeReservas } from "./VentanaDeReservas.cliente";
import type { FichaDelTitular } from "./vista-de-la-reserva";

/**
 * «Vincular cliente» con la ficha que ya tiene el documento del titular: la ventana pregunta con su nombre y confirma. Confirmar vincula todas las habitaciones sin cliente: si son más de una, se
 * listan. No se deshace (el foco inicial va al título); repetirlo no escribe de nuevo.
 */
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
      proposito="confirmar"
    >
      <Texto>{ficha.pregunta}</Texto>
      {ficha.habitaciones.length < 2 ? null : (
        <ul className={estilos["habitaciones-a-vincular"]}>
          {ficha.habitaciones.map((h) => (
            <li key={h}>{h}</li>
          ))}
        </ul>
      )}
    </VentanaDeReservas>
  );
}
