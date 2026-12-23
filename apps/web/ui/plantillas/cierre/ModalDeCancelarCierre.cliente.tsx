"use client";

import { useId, useState } from "react";
import type { Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import { Boton } from "../../componentes/Boton.cliente";
import { Superposicion } from "../../patrones/Superposicion";
import { BotonDeAccionDelCierre, type AccionDelCierre } from "./BotonDeAccionDelCierre.cliente";
import estilos from "./PantallaDelCierre.module.css";

type Props = Readonly<{
  accion: AccionDelCierre;
  armarPedido: () => Readonly<Record<string, unknown>>;
  alResponder: (respuesta: Respuesta<unknown>) => void;
  /** «Volver» (o cerrar el cuadro): no se manda nada. */
  alVolver: () => void;
}>;

/**
 * «Cancelar cierre» pide confirmación (DEC-CAJ-138): hasta que no se confirma acá no sale ningún pedido y las marcas de «Reconocer» quedan como estaban. El foco inicial va al título (propósito «confirmar»).
 * Con el pedido en vuelo no se puede volver ni cerrar. Un doble toque es un solo envío (`BotonDeAccionDelCierre`); el servidor valida igual.
 */
export function ModalDeCancelarCierre({ accion, armarPedido, alResponder, alVolver }: Props) {
  const [enCurso, setEnCurso] = useState(false);
  const idDeLaPregunta = useId();
  return (
    <Superposicion
      abierta
      proposito="confirmar"
      titulo={texto({}, "caja.sesion.cancelar_cierre")}
      alCerrar={alVolver}
      cerrable={!enCurso}
      etiquetaDeCerrar={texto({}, "vidriera.producto.cerrar")}
      idDeLaDescripcion={idDeLaPregunta}
    >
      <div className={estilos["formulario"]}>
        <p id={idDeLaPregunta}>{texto({}, "cierre.cancelar_cierre.pregunta")}</p>
        <div className={estilos["botones"]}>
          <Boton variante="secundaria" ancho="completo" deshabilitado={enCurso} alTocar={alVolver}>
            {texto({}, "ventas.ticket.volver")}
          </Boton>
          <BotonDeAccionDelCierre
            variante="peligro"
            accion={accion}
            conClave={false}
            armarPedido={armarPedido}
            alResponder={alResponder}
            alCambiarEnCurso={setEnCurso}
          >
            {texto({}, "caja.sesion.cancelar_cierre")}
          </BotonDeAccionDelCierre>
        </div>
      </div>
    </Superposicion>
  );
}
