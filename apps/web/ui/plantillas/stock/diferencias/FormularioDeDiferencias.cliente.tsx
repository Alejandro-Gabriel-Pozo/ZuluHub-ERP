"use client";

import { useState } from "react";
import { Campo } from "../../../componentes/Campo";
import { FormularioDeFiltros } from "../../../patrones/FormularioDeFiltros";
import estilos from "./PantallaDeDiferencias.module.css";

export type PropsDeFormularioDeDiferencias = Readonly<{
  /** Adónde envía el formulario (GET): la pestaña. */
  accion: string;
  desde: string;
  hasta: string;
  textos: Readonly<{ desde: string; hasta: string; aplicar: string }>;
}>;

/**
 * El período de «Diferencias observadas»: dos fechas y «Aplicar filtros» en un formulario GET que anda sin JavaScript. Solo manda las fechas, así que vuelve a mostrar todos los depósitos. El estado de
 * acá solo mantiene los campos controlados; quien arma la pantalla le pone `key` con el período aplicado. Sin reglas: lo permitido lo decide el servidor.
 */
export function FormularioDeDiferencias({
  accion,
  desde,
  hasta,
  textos,
}: PropsDeFormularioDeDiferencias) {
  const [valorDesde, setDesde] = useState(desde);
  const [valorHasta, setHasta] = useState(hasta);
  return (
    <FormularioDeFiltros accion={accion} aplicar={textos.aplicar}>
      <div className={estilos["fechas"]}>
        <Campo
          dato="fecha-desde-de-diferencias-observadas"
          etiqueta={textos.desde}
          nombre="desde"
          tipo="date"
          valor={valorDesde}
          alCambiar={setDesde}
        />
        <Campo
          dato="fecha-hasta-de-diferencias-observadas"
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
