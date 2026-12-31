"use client";

import { useState } from "react";
import { Campo } from "../../componentes/Campo";
import { FormularioDeFiltros } from "../../patrones/FormularioDeFiltros";
import estilos from "./FormularioDeExportarLaCaja.module.css";

export type PropsDeFormularioDeExportarLaCaja = Readonly<{
  /** La jornada que se está viendo: con ella empieza «Fecha». */
  fecha: string;
  textos: Readonly<{ fecha: string; exportar: string }>;
}>;

/**
 * «Exportar» de la caja del día, plegado debajo del Cierre del día: la fecha (la de la jornada que se ve, editable para bajar un día ya cerrado) y el botón, apagado sin fecha, en un formulario
 * GET (la respuesta es el archivo, así que la pantalla no cambia). No lleva ninguna regla: el servidor decide qué se puede y dice qué pasa.
 */
export function FormularioDeExportarLaCaja({ fecha, textos }: PropsDeFormularioDeExportarLaCaja) {
  const [dia, setDia] = useState(fecha);
  return (
    <details className={estilos["panel"]}>
      <summary className={estilos["resumen"]}>{textos.exportar}</summary>
      <FormularioDeFiltros
        accion="/caja/cierre-del-dia/exportar"
        aplicar={textos.exportar}
        variante="secundaria"
        deshabilitado={dia === ""}
      >
        <Campo
          dato="fecha-de-la-caja-a-exportar"
          etiqueta={textos.fecha}
          nombre="fecha"
          tipo="date"
          valor={dia}
          alCambiar={setDia}
        />
      </FormularioDeFiltros>
    </details>
  );
}
