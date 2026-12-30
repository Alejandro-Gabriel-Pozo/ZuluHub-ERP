"use client";

import { useState } from "react";
import { Selector } from "../../componentes/Selector";
import { FormularioDeFiltros } from "../../patrones/FormularioDeFiltros";

export type PropsDeFiltroDeParaRevisar = Readonly<{
  accion: string;
  sucursales: readonly Readonly<{ id: string; nombre: string }>[];
  /** `""` si todavía no hay ninguna elegida. Nunca hay una opción «todas». */
  sucursalId: string;
  textos: Readonly<{ sucursal: string; elegirSucursal: string; aplicar: string }>;
}>;

/** El filtro de sucursal de «Para revisar», en un formulario GET que anda sin JavaScript. */
export function FiltroDeParaRevisar({
  accion,
  sucursales,
  sucursalId,
  textos,
}: PropsDeFiltroDeParaRevisar) {
  const [sucursal, setSucursal] = useState(sucursalId);
  return (
    <FormularioDeFiltros accion={accion} aplicar={textos.aplicar}>
      <Selector
        dato="sucursal-de-para-revisar"
        etiqueta={textos.sucursal}
        nombre="sucursal"
        valor={sucursal}
        alCambiar={setSucursal}
        textoDeElegir={sucursalId === "" ? textos.elegirSucursal : undefined}
        opciones={sucursales.map((s) => ({ valor: s.id, etiqueta: s.nombre }))}
      />
    </FormularioDeFiltros>
  );
}
