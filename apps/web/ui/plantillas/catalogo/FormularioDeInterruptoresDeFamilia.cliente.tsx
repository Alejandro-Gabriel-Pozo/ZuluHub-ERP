"use client";

import { useState } from "react";
import { Boton } from "../../componentes/Boton.cliente";
import { Casilla } from "../../componentes/Casilla";
import { BotonDeEnvio } from "../../patrones/BotonDeEnvio.cliente";
import {
  FormularioDeAccion,
  type AccionDeFormulario,
} from "../../patrones/FormularioDeAccion.cliente";
import type { FichaDeFamiliaArmada } from "./modelo-de-familia";

export type PropsDeFormularioDeInterruptoresDeFamilia = Readonly<{
  interruptores: FichaDeFamiliaArmada["interruptores"];
  /** `guardarInterruptoresDeFamiliaAccion` con la familia y la versión que se vieron ya ligadas (`bind`): ni el id ni la versión viajan en un campo. */
  accion: AccionDeFormulario;
}>;

/**
 * Los interruptores «Agrupar en la carta» y «Agrupar en el POS» de la ficha de una familia (maqueta `familias.html`): dos casillas y «Guardar». La marcada viaja como `on` y la desmarcada no
 * viaja: el servidor lo lee como el ESTADO que se quiere (no un alternar), así repetir el envío es inocuo. Mientras envía el botón no se puede volver a tocar. Sin permiso «Guardar» sale
 * apagado y las casillas se ven con su estado real, sin cambiar (solo una ayuda: el guard decide; DEC-0346). Un rechazo (versión vieja, sin permiso) sale debajo con el patrón común.
 */
export function FormularioDeInterruptoresDeFamilia({
  interruptores,
  accion,
}: PropsDeFormularioDeInterruptoresDeFamilia) {
  const [carta, setCarta] = useState(interruptores.carta.marcada);
  const [pos, setPos] = useState(interruptores.pos.marcada);
  return (
    <FormularioDeAccion accion={accion}>
      <Casilla
        dato="agrupar-familia-en-carta"
        etiqueta={interruptores.carta.etiqueta}
        nombre="agruparEnCarta"
        marcada={carta}
        alCambiar={setCarta}
        apagada={!interruptores.puede}
      />
      <Casilla
        dato="agrupar-familia-en-pos"
        etiqueta={interruptores.pos.etiqueta}
        nombre="agruparEnPos"
        marcada={pos}
        alCambiar={setPos}
        apagada={!interruptores.puede}
      />
      {interruptores.puede ? (
        <BotonDeEnvio>{interruptores.guardar}</BotonDeEnvio>
      ) : (
        <Boton deshabilitado>{interruptores.guardar}</Boton>
      )}
    </FormularioDeAccion>
  );
}
