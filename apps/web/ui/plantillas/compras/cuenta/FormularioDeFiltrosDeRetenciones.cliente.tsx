"use client";

import { useState } from "react";
import { Campo } from "../../../componentes/Campo";
import { FormularioDeFiltros } from "../../../patrones/FormularioDeFiltros";
import estilos from "../lista/FormularioDeFiltrosDeCompras.module.css";

export type PropsDeFormularioDeFiltrosDeRetenciones = Readonly<{
  /** Adónde envía el formulario (GET): el listado. */
  accion: string;
  /** El período que se aplicó (`AAAA-MM-DD`): valor inicial de los dos campos. */
  periodo: Readonly<{ desde: string; hasta: string }>;
  textos: Readonly<{ desde: string; hasta: string; aplicar: string }>;
}>;

/**
 * Los filtros de «Retenciones con datos incompletos»: el período por fecha del pago (desde y hasta), en un formulario GET que anda sin JavaScript. El que arma la pantalla le pone `key` con el período aplicado para que uno nuevo lo
 * reinicie. No lleva ninguna regla: el rango máximo y las fechas válidas los decide el servidor.
 */
export function FormularioDeFiltrosDeRetenciones({
  accion,
  periodo,
  textos,
}: PropsDeFormularioDeFiltrosDeRetenciones) {
  const [desde, setDesde] = useState(periodo.desde);
  const [hasta, setHasta] = useState(periodo.hasta);
  return (
    <FormularioDeFiltros accion={accion} aplicar={textos.aplicar}>
      <div className={estilos["fechas"]}>
        <Campo
          dato="fecha-desde-de-retenciones-incompletas"
          etiqueta={textos.desde}
          nombre="desde"
          tipo="date"
          valor={desde}
          alCambiar={setDesde}
        />
        <Campo
          dato="fecha-hasta-de-retenciones-incompletas"
          etiqueta={textos.hasta}
          nombre="hasta"
          tipo="date"
          valor={hasta}
          alCambiar={setHasta}
        />
      </div>
    </FormularioDeFiltros>
  );
}
