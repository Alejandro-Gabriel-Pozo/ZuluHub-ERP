"use client";

import { REGLA_DE_CANTIDAD } from "../../../../../src/capacidades/experiencia/reglas-de-cantidad";
import { CampoNumero } from "../../componentes/CampoNumero";
import type { EnDolaresEscrito } from "./modelo-en-dolares";

/** El total en dólares y la cotización de una factura en dólares (DEC-COM-274). Es solo una anotación: la pantalla no convierte nada y los importes de la factura se cargan en pesos. */
export function CamposEnDolares({
  valor,
  alCambiar,
  textos,
}: Readonly<{
  valor: EnDolaresEscrito;
  alCambiar: (valor: EnDolaresEscrito) => void;
  textos: Readonly<{ totalEnDolares: string; cotizacion: string }>;
}>) {
  return (
    <>
      <CampoNumero
        dato="total-en-dolares-de-factura"
        etiqueta={textos.totalEnDolares}
        valor={valor.totalOriginal}
        alCambiar={(totalOriginal) => {
          alCambiar({ ...valor, totalOriginal });
        }}
        regla={REGLA_DE_CANTIDAD}
      />
      <CampoNumero
        dato="cotizacion-de-factura"
        etiqueta={textos.cotizacion}
        valor={valor.cotizacion}
        alCambiar={(cotizacion) => {
          alCambiar({ ...valor, cotizacion });
        }}
        regla={REGLA_DE_CANTIDAD}
      />
    </>
  );
}
