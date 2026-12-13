"use client";

import { useState } from "react";
import { TOPE_DE_CARACTERES_DEL_MOTIVO_DE_CANCELACION } from "../../../../../src/primitivas/texto/motivo-de-cancelacion-de-estadia";
import { Campo } from "../../componentes/Campo";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import type { TextosDeLaVentanaDeCancelar } from "./vista-de-la-reserva";
import { VentanaDeReservas } from "./VentanaDeReservas.cliente";

/**
 * La ventana de «Cancelar» una habitación (maqueta v1 del dueño; DEC-RES-046): pide el motivo, obligatorio, y ofrece «Volver» y «Cancelar». El botón que envía sale apagado hasta que hay un motivo; qué
 * motivo vale lo decide el servidor (el tope es el de la primitiva del dato, nunca un número escrito acá). Cancelar libera las noches de ESA habitación: la estadía la liga la página con `.bind`.
 */
export function VentanaDeCancelarEstadia({
  titulo,
  accion,
  textos,
}: Readonly<{
  /** «Cancelar · Habitación 101». */
  titulo: string;
  accion: AccionDeFormulario;
  textos: TextosDeLaVentanaDeCancelar;
}>) {
  const [motivo, setMotivo] = useState("");
  return (
    <VentanaDeReservas
      abrir={textos.cancelar}
      varianteDeAbrir="peligro"
      titulo={titulo}
      accion={accion}
      confirmar={textos.cancelar}
      varianteDeConfirmar="peligro"
      cancelar={textos.volver}
      cerrar={textos.cerrar}
      completo={motivo.trim() !== ""}
    >
      <Campo
        dato="motivo-de-cancelacion-de-la-estadia"
        etiqueta={textos.motivo}
        nombre="motivo"
        valor={motivo}
        alCambiar={setMotivo}
        largoMaximo={TOPE_DE_CARACTERES_DEL_MOTIVO_DE_CANCELACION}
        autoComplete="off"
      />
    </VentanaDeReservas>
  );
}
