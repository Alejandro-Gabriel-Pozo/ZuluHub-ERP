"use client";

import { useState } from "react";
import { Campo } from "../../componentes/Campo";
import { FormularioDeFiltros } from "../../patrones/FormularioDeFiltros";
import type { CortesiasArmadas } from "./modelo-de-cortesias";

/** El período de «Cortesías» en un formulario GET que anda sin JavaScript. Qué fechas valen lo decide el servidor. La pantalla le pone `key` con el período aplicado. */
export function FormularioDeFiltrosDeCortesias({
  accion,
  periodo,
  textos,
  error,
}: CortesiasArmadas["filtros"]) {
  const [desde, setDesde] = useState(periodo.desde);
  const [hasta, setHasta] = useState(periodo.hasta);
  return (
    <FormularioDeFiltros accion={accion} aplicar={textos.aplicar}>
      <Campo
        dato="fecha-desde-de-cortesias"
        etiqueta={textos.desde}
        nombre="desde"
        tipo="date"
        valor={desde}
        alCambiar={setDesde}
      />
      <Campo
        dato="fecha-hasta-de-cortesias"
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
