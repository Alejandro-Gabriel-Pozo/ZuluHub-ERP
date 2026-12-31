"use client";

import { useState } from "react";
import { Campo } from "../../../componentes/Campo";
import { FormularioDeFiltros } from "../../../patrones/FormularioDeFiltros";
import { RUTAS_DE_EXPORTAR_STOCK } from "../rutas-de-stock";
import estilos from "./FormularioDeExportarMovimientos.module.css";

export type PropsDeFormularioDeExportarMovimientos = Readonly<{
  textos: Readonly<{ desde: string; hasta: string; exportar: string }>;
}>;

/**
 * El período de los movimientos que se bajan a Excel, plegado bajo «Exportar» para que no parezca un filtro de la lista: dos fechas y el botón, apagado hasta tener las dos, en un formulario GET
 * (la respuesta es el archivo, así que la pantalla no cambia). No lleva ninguna regla: el orden y el largo del período los decide el servidor, que dice qué corregir.
 */
export function FormularioDeExportarMovimientos({
  textos,
}: PropsDeFormularioDeExportarMovimientos) {
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  return (
    <details className={estilos["panel"]}>
      <summary className={estilos["resumen"]}>{textos.exportar}</summary>
      <FormularioDeFiltros
        accion={RUTAS_DE_EXPORTAR_STOCK.movimientos}
        aplicar={textos.exportar}
        variante="secundaria"
        deshabilitado={desde === "" || hasta === ""}
      >
        <Campo
          dato="fecha-desde-de-movimientos-de-stock"
          etiqueta={textos.desde}
          nombre="desde"
          tipo="date"
          valor={desde}
          alCambiar={setDesde}
        />
        <Campo
          dato="fecha-hasta-de-movimientos-de-stock"
          etiqueta={textos.hasta}
          nombre="hasta"
          tipo="date"
          valor={hasta}
          alCambiar={setHasta}
        />
      </FormularioDeFiltros>
    </details>
  );
}
