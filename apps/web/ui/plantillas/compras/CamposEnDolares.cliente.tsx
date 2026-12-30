"use client";

import { REGLA_DE_COSTO_UNITARIO } from "../../../../../src/capacidades/experiencia/reglas-de-cantidad";
import { CampoImporte } from "../../componentes/CampoImporte";
import { CampoNumero } from "../../componentes/CampoNumero";
import { loQueFaltaEnDolares, type EnDolaresEscrito } from "./modelo-en-dolares";

/** El total en dólares y la cotización de una factura en dólares (DEC-COM-274). Es solo una anotación: la pantalla no convierte nada y los importes de la factura se cargan en pesos. */
export function CamposEnDolares({
  valor,
  alCambiar,
  textos,
}: Readonly<{
  valor: EnDolaresEscrito;
  alCambiar: (valor: EnDolaresEscrito) => void;
  textos: Readonly<{ totalEnDolares: string; cotizacion: string; faltaCompletar: string }>;
}>) {
  // El botón de guardar queda apagado: el campo que lo apaga se marca (DEC-PAN-138).
  const falta = loQueFaltaEnDolares(valor);
  return (
    <>
      <CampoImporte
        dato="total-en-dolares-de-factura"
        etiqueta={textos.totalEnDolares}
        simbolo="US$"
        error={falta.totalOriginal ? textos.faltaCompletar : undefined}
        valor={valor.totalOriginal}
        alCambiar={(totalOriginal) => {
          alCambiar({ ...valor, totalOriginal });
        }}
      />
      <CampoNumero
        dato="cotizacion-de-factura"
        etiqueta={textos.cotizacion}
        valor={valor.cotizacion}
        alCambiar={(cotizacion) => {
          alCambiar({ ...valor, cotizacion });
        }}
        regla={REGLA_DE_COSTO_UNITARIO}
        error={falta.cotizacion ? textos.faltaCompletar : undefined}
      />
    </>
  );
}
