"use client";

import { useState } from "react";
import { Campo } from "../../componentes/Campo";
import { FormularioDeFiltros } from "../../patrones/FormularioDeFiltros";
import type { CerradasArmadas } from "./modelo-de-cerradas-sin-consumo";

/** El período del reporte en un formulario GET que anda sin JavaScript. Qué fechas valen lo decide el servidor. La pantalla le pone `key` con el período aplicado. */
export function FormularioDeFiltrosDeCerradas({
  accion,
  periodo,
  textos,
  error,
}: CerradasArmadas["filtros"]) {
  const [desde, setDesde] = useState(periodo.desde);
  const [hasta, setHasta] = useState(periodo.hasta);
  return (
    <FormularioDeFiltros accion={accion} aplicar={textos.aplicar}>
      <Campo
        dato="fecha-desde-de-cerradas-sin-consumo"
        etiqueta={textos.desde}
        nombre="desde"
        tipo="date"
        valor={desde}
        alCambiar={setDesde}
      />
      <Campo
        dato="fecha-hasta-de-cerradas-sin-consumo"
        etiqueta={textos.hasta}
        nombre="hasta"
        tipo="date"
        valor={hasta}
        alCambiar={setHasta}
        error={error}
      />
    </FormularioDeFiltros>
  );
}
