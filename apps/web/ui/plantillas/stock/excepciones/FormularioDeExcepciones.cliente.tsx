"use client";

import { useState } from "react";
import { Campo } from "../../../componentes/Campo";
import { FormularioDeFiltros } from "../../../patrones/FormularioDeFiltros";

export type PropsDeFormularioDeExcepciones = Readonly<{
  /** Adónde envía el formulario (GET): la pestaña. */
  accion: string;
  fecha: string;
  textos: Readonly<{ fecha: string; aplicar: string }>;
}>;

/**
 * El día de «Excepciones»: una fecha y «Aplicar filtros» en un formulario GET que anda sin JavaScript. El estado de acá solo mantiene el campo controlado; quien arma la pantalla le pone `key` con el
 * día aplicado. Sin reglas: lo permitido lo decide el servidor.
 */
export function FormularioDeExcepciones({ accion, fecha, textos }: PropsDeFormularioDeExcepciones) {
  const [valor, setValor] = useState(fecha);
  return (
    <FormularioDeFiltros accion={accion} aplicar={textos.aplicar}>
      <Campo
        dato="fecha-de-excepciones-de-stock"
        etiqueta={textos.fecha}
        nombre="fecha"
        tipo="date"
        valor={valor}
        alCambiar={setValor}
      />
    </FormularioDeFiltros>
  );
}
