"use client";

import { Campo } from "../../componentes/Campo";
import { CampoImporte } from "../../componentes/CampoImporte";
import {
  conElImporte,
  conLaDescripcion,
  faltaLaDescripcion,
  type PercepcionesEscritas,
  type TipoDePercepcion,
} from "./modelo-de-percepciones";
import type { TextosDeNuevaCompra } from "./nueva/textos-de-nueva-compra";

export type PropsDeCamposDePercepciones = Readonly<{
  valor: PercepcionesEscritas;
  alCambiar: (percepciones: PercepcionesEscritas) => void;
  textos: Pick<
    TextosDeNuevaCompra,
    | "percepciones"
    | "percepcionIva"
    | "percepcionOtrosNacionales"
    | "percepcionIngresosBrutos"
    | "percepcionMunicipal"
    | "impuestoInterno"
    | "otroTributo"
    | "otroTributoDescripcion"
  >;
}>;

/**
 * Las percepciones de una factura o de un gasto (PERCEP-1, DEC-COM-090): seis campos de importe fijos, uno por tipo y en el orden de los tipos, todos opcionales y en blanco, y la descripción de «otro tributo». Un solo componente para
 * «Nueva compra», «Cargar factura», el reemplazo y «Nuevo gasto». Con importe en «otro tributo» y sin descripción, la descripción queda marcada como inválida (sin ningún texto) y quien arma el envío lo deja apagado
 * (`faltaLaDescripcion`). La pantalla no suma ni valida importes: el servidor decide.
 */
export function CamposDePercepciones({ valor, alCambiar, textos }: PropsDeCamposDePercepciones) {
  const importe = (tipo: TipoDePercepcion) => valor.importes[tipo] ?? "";
  return (
    <fieldset>
      <legend>{textos.percepciones}</legend>
      <CampoImporte
        dato="percepcion-de-iva"
        etiqueta={textos.percepcionIva}
        valor={importe("PERCEPCION_IVA")}
        alCambiar={(v) => {
          alCambiar(conElImporte(valor, "PERCEPCION_IVA", v));
        }}
      />
      <CampoImporte
        dato="percepcion-de-otros-impuestos-nacionales"
        etiqueta={textos.percepcionOtrosNacionales}
        valor={importe("PERCEPCION_OTROS_NACIONALES")}
        alCambiar={(v) => {
          alCambiar(conElImporte(valor, "PERCEPCION_OTROS_NACIONALES", v));
        }}
      />
      <CampoImporte
        dato="percepcion-de-ingresos-brutos"
        etiqueta={textos.percepcionIngresosBrutos}
        valor={importe("PERCEPCION_INGRESOS_BRUTOS")}
        alCambiar={(v) => {
          alCambiar(conElImporte(valor, "PERCEPCION_INGRESOS_BRUTOS", v));
        }}
      />
      <CampoImporte
        dato="percepcion-municipal"
        etiqueta={textos.percepcionMunicipal}
        valor={importe("PERCEPCION_MUNICIPAL")}
        alCambiar={(v) => {
          alCambiar(conElImporte(valor, "PERCEPCION_MUNICIPAL", v));
        }}
      />
      <CampoImporte
        dato="impuesto-interno"
        etiqueta={textos.impuestoInterno}
        valor={importe("IMPUESTO_INTERNO")}
        alCambiar={(v) => {
          alCambiar(conElImporte(valor, "IMPUESTO_INTERNO", v));
        }}
      />
      <CampoImporte
        dato="otro-tributo"
        etiqueta={textos.otroTributo}
        valor={importe("OTRO_TRIBUTO")}
        alCambiar={(v) => {
          alCambiar(conElImporte(valor, "OTRO_TRIBUTO", v));
        }}
      />
      <Campo
        dato="descripcion-del-otro-tributo"
        etiqueta={textos.otroTributoDescripcion}
        valor={valor.descripcion}
        invalido={faltaLaDescripcion(valor)}
        alCambiar={(v) => {
          alCambiar(conLaDescripcion(valor, v));
        }}
      />
    </fieldset>
  );
}
