"use client";

import { useState } from "react";
import { Campo } from "../../componentes/Campo";
import { Selector } from "../../componentes/Selector";
import { FormularioDeFiltros } from "../../patrones/FormularioDeFiltros";

export type PropsDeFormularioDeCortesiasDeVentas = Readonly<{
  /** Adónde envía el formulario (GET): el reporte. */
  accion: string;
  sucursales: readonly Readonly<{ id: string; nombre: string }>[];
  /** `""` si todavía no hay ninguna elegida. Nunca hay una opción «todas». */
  sucursalId: string;
  desde: string;
  hasta: string;
  textos: Readonly<{
    sucursal: string;
    elegirSucursal: string;
    desde: string;
    hasta: string;
    aplicar: string;
  }>;
}>;

/**
 * Los filtros de «Cortesías» de ventas en un formulario GET que anda sin JavaScript. El estado de acá solo mantiene los campos controlados; el que arma la pantalla le pone `key` con lo aplicado. Qué sucursal y qué período valen lo decide el
 * servidor.
 */
export function FormularioDeCortesiasDeVentas({
  accion,
  sucursales,
  sucursalId,
  desde,
  hasta,
  textos,
}: PropsDeFormularioDeCortesiasDeVentas) {
  const [sucursal, setSucursal] = useState(sucursalId);
  const [valorDesde, setDesde] = useState(desde);
  const [valorHasta, setHasta] = useState(hasta);
  return (
    <FormularioDeFiltros accion={accion} aplicar={textos.aplicar}>
      <Selector
        dato="sucursal-del-reporte-de-cortesias"
        etiqueta={textos.sucursal}
        nombre="sucursal"
        valor={sucursal}
        alCambiar={setSucursal}
        textoDeElegir={sucursalId === "" ? textos.elegirSucursal : undefined}
        opciones={sucursales.map((s) => ({ valor: s.id, etiqueta: s.nombre }))}
      />
      <Campo
        dato="fecha-desde-del-reporte-de-cortesias"
        etiqueta={textos.desde}
        nombre="desde"
        tipo="date"
        valor={valorDesde}
        alCambiar={setDesde}
      />
      <Campo
        dato="fecha-hasta-del-reporte-de-cortesias"
        etiqueta={textos.hasta}
        nombre="hasta"
        tipo="date"
        valor={valorHasta}
        alCambiar={setHasta}
      />
    </FormularioDeFiltros>
  );
}
