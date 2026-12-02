"use client";

import { Campo } from "../../componentes/Campo";
import { Selector } from "../../componentes/Selector";
import type { OpcionesDeAltaRapida } from "./modelo-de-alta-rapida";

export type ValoresDeAltaRapida = Readonly<{ clase: string; nombre: string; unidad: string }>;

export type PropsDeCamposDeAltaRapida = Readonly<{
  textos: Readonly<{ queEs: string; nombre: string; unidad: string }>;
  opciones: OpcionesDeAltaRapida;
  valores: ValoresDeAltaRapida;
  alCambiar: (cambio: Partial<ValoresDeAltaRapida>) => void;
  deshabilitado?: boolean;
}>;

/**
 * Los tres campos del alta rápida de un producto de la cocina (DEC-PRO-011 y DEC-PRO-013): «¿Qué es?», «Nombre» y «Unidad», en ese orden. Los usan «Nuevo producto» dentro de la hoja de ingredientes y cada
 * fila de la carga rápida: una regla, un lugar. Es el alta rápida de siempre (nombre, clase y unidad): no hay campos nuevos. Qué es un nombre, una clase o una unidad válidos lo decide el servidor.
 */
export function CamposDeAltaRapida({
  textos,
  opciones,
  valores,
  alCambiar,
  deshabilitado = false,
}: PropsDeCamposDeAltaRapida) {
  return (
    <>
      <Selector
        dato="clase-de-uso-de-producto"
        etiqueta={textos.queEs}
        valor={valores.clase}
        alCambiar={(clase) => {
          alCambiar({ clase });
        }}
        opciones={opciones.clases}
        deshabilitado={deshabilitado}
      />
      <Campo
        dato="nombre-de-producto"
        etiqueta={textos.nombre}
        autoComplete="off"
        valor={valores.nombre}
        alCambiar={(nombre) => {
          alCambiar({ nombre });
        }}
        deshabilitado={deshabilitado}
      />
      <Selector
        dato="unidad-de-medida-de-producto"
        etiqueta={textos.unidad}
        valor={valores.unidad}
        alCambiar={(unidad) => {
          alCambiar({ unidad });
        }}
        opciones={opciones.unidades}
        deshabilitado={deshabilitado}
      />
    </>
  );
}
