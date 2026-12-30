"use client";

import { useState } from "react";
import { Campo } from "../../../componentes/Campo";
import { FormularioDeFiltros } from "../../../patrones/FormularioDeFiltros";
import { RUTAS_DE_EXPORTAR_STOCK } from "../rutas-de-stock";

export type PropsDeFormularioDeExportarMovimientos = Readonly<{
  textos: Readonly<{ desde: string; hasta: string; exportar: string }>;
}>;

/**
 * El período de los movimientos que se bajan a Excel: dos fechas obligatorias y «Exportar», en un formulario GET que anda sin JavaScript (la respuesta es el archivo, así que la pantalla no
 * cambia). No lleva ninguna regla: lo permitido (fechas válidas, hasta 12 meses) lo decide el servidor.
 */
export function FormularioDeExportarMovimientos({
  textos,
}: PropsDeFormularioDeExportarMovimientos) {
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  return (
    <FormularioDeFiltros
      accion={RUTAS_DE_EXPORTAR_STOCK.movimientos}
      aplicar={textos.exportar}
      variante="secundaria"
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
  );
}
