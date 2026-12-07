"use client";

import { useState } from "react";
import { Campo } from "../../../componentes/Campo";
import { FormularioDeFiltros } from "../../../patrones/FormularioDeFiltros";
import estilos from "../lista/FormularioDeFiltrosDeCompras.module.css";

export type PropsDeFormularioDelGastoPorRubro = Readonly<{
  /** Adónde envía el formulario (GET): el informe. */
  accion: string;
  desde: string | null;
  hasta: string | null;
  textos: Readonly<{ desde: string; hasta: string; aplicar: string }>;
}>;

/**
 * El período del informe de gasto: dos fechas y «Aplicar filtros», en un formulario GET que anda sin JavaScript. El estado de acá solo mantiene los campos controlados; el que arma la pantalla le pone `key` con el período aplicado
 * para que uno nuevo lo reinicie. No lleva ninguna regla: lo permitido (fechas válidas, hasta 12 meses) lo decide el servidor.
 */
export function FormularioDelGastoPorRubro({
  accion,
  desde,
  hasta,
  textos,
}: PropsDeFormularioDelGastoPorRubro) {
  const [valorDesde, setDesde] = useState(desde ?? "");
  const [valorHasta, setHasta] = useState(hasta ?? "");
  return (
    <FormularioDeFiltros accion={accion} aplicar={textos.aplicar}>
      <div className={estilos["fechas"]}>
        <Campo
          dato="fecha-desde-del-gasto-por-rubro"
          etiqueta={textos.desde}
          nombre="desde"
          tipo="date"
          valor={valorDesde}
          alCambiar={setDesde}
        />
        <Campo
          dato="fecha-hasta-del-gasto-por-rubro"
          etiqueta={textos.hasta}
          nombre="hasta"
          tipo="date"
          valor={valorHasta}
          alCambiar={setHasta}
        />
      </div>
    </FormularioDeFiltros>
  );
}
