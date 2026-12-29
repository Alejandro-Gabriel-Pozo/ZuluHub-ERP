"use client";

import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import { Boton } from "../../componentes/Boton.cliente";
import { Superposicion } from "../../patrones/Superposicion";
import { Texto } from "../../primitivas/Texto";
import { vistaDeLosPasos } from "./modelo-de-emision";
import estilos from "./PantallaDeEmitirFactura.module.css";

/** La pregunta al sacar al cliente que la factura proponía (dueño, 29/12/2026): deja seguir, y el servidor anota quién. */
export function ConfirmarSinCliente({
  abierta,
  cliente,
  alVolver,
  alConfirmar,
  diccionario,
}: Readonly<{
  abierta: boolean;
  cliente: string;
  alVolver: () => void;
  alConfirmar: () => void;
  diccionario: DiccionarioResuelto;
}>) {
  const { botones } = vistaDeLosPasos(diccionario);
  return (
    <Superposicion
      abierta={abierta}
      titulo={botones.emitir}
      proposito="confirmar"
      alCerrar={alVolver}
      cerrable
      etiquetaDeCerrar={texto(diccionario, "salon.texto.escritorio_cerrar")}
    >
      <Texto>{texto(diccionario, "fiscal.pantalla.confirmar_sin_cliente", { cliente })}</Texto>
      <div className={estilos["acciones"]}>
        <div className={estilos["accion"]}>
          <Boton ancho="completo" variante="secundaria" alTocar={alVolver}>
            {botones.volver}
          </Boton>
        </div>
        <div className={estilos["accion"]}>
          <Boton ancho="completo" alTocar={alConfirmar}>
            {botones.emitir}
          </Boton>
        </div>
      </div>
    </Superposicion>
  );
}
