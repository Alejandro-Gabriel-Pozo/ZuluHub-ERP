"use client";

import { useState } from "react";
import { Campo } from "../../componentes/Campo";
import { Casilla } from "../../componentes/Casilla";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import type { TextosDeCamas } from "./modelo-de-camas";
import { VentanaDeReservas } from "./VentanaDeReservas.cliente";
import { useCambioDeEstado } from "./useCambioDeEstado";

/**
 * Las ventanas de «Camas» (maqueta v3 del dueño, DEC-RES-040): agregar y editar una cama (nombre y descripción) y el interruptor «Activa» de cada fila. Solo se piden los datos y se ofrece el
 * botón que envía cuando están los dos: la validez (nombre repetido, largos) la decide el servidor y vuelve con su texto.
 */

export type PropsDeVentanaDeCama = Readonly<{
  abrir: string;
  titulo: string;
  accion: AccionDeFormulario;
  textos: TextosDeCamas;
  nombre: string;
  descripcion: string;
  primaria?: boolean;
}>;

/** «Agregar cama» y «Editar»: el nombre y la descripción («2 camas individuales»). */
export function VentanaDeCama({
  abrir,
  titulo,
  accion,
  textos,
  nombre: nombreInicial,
  descripcion: descripcionInicial,
  primaria = false,
}: PropsDeVentanaDeCama) {
  const [nombre, setNombre] = useState(nombreInicial);
  const [descripcion, setDescripcion] = useState(descripcionInicial);
  return (
    <VentanaDeReservas
      abrir={abrir}
      varianteDeAbrir={primaria ? "primaria" : "secundaria"}
      titulo={titulo}
      accion={accion}
      confirmar={textos.guardar}
      cancelar={textos.cancelar}
      cerrar={textos.cerrar}
      completo={nombre.trim() !== "" && descripcion.trim() !== ""}
    >
      <Campo
        dato="nombre-de-la-cama"
        etiqueta={textos.nombreDeLaCama}
        nombre="nombre"
        valor={nombre}
        alCambiar={setNombre}
        autoComplete="off"
      />
      <Campo
        dato="descripcion-de-la-cama"
        etiqueta={textos.descripcion}
        nombre="descripcion"
        valor={descripcion}
        alCambiar={setDescripcion}
        autoComplete="off"
      />
    </VentanaDeReservas>
  );
}

/** El interruptor «Activa» de la fila: marca el estado real y, con la oferta, manda la acción ya ligada al tocarlo; un rechazo sale debajo y el interruptor sigue como estaba. */
export function InterruptorDeLaCama({
  etiqueta,
  marcada,
  apagada,
  accion,
}: Readonly<{ etiqueta: string; marcada: boolean; apagada: boolean; accion: AccionDeFormulario }>) {
  const { error, enCurso, cambiar } = useCambioDeEstado(accion);
  return (
    <div>
      <Casilla
        dato="cama-activa"
        etiqueta={etiqueta}
        marcada={marcada}
        alCambiar={cambiar}
        apagada={apagada || enCurso}
      />
      {error === null ? null : <ErrorDeRespuesta error={error} />}
    </div>
  );
}
