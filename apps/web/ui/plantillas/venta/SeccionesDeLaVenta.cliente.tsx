"use client";

import estilos from "./VentaRapida.module.css";
import type { SeccionDeLaVenta, TextosDeLaVenta } from "./modelo-de-venta-rapida";

export type PropsDeSeccionesDeLaVenta = Readonly<{
  secciones: readonly SeccionDeLaVenta[];
  /** La sección elegida; `null` = «Todo». */
  elegida: string | null;
  textos: TextosDeLaVenta;
  alElegir: (seccionId: string | null) => void;
}>;

/**
 * La fila de secciones de la venta rápida: «Todo» y una por sección, la elegida con `aria-pressed`. Solo presentación (sale de `PantallaDeVentaRapida` para que no pase el tope de líneas por archivo):
 * elegir una sección solo filtra lo que se ve. Sin secciones no se dibuja.
 */
export function SeccionesDeLaVenta({
  secciones,
  elegida,
  textos,
  alElegir,
}: PropsDeSeccionesDeLaVenta) {
  if (secciones.length === 0) return null;
  return (
    <div className={estilos["secciones"]} role="group" aria-label={textos.secciones}>
      <button
        type="button"
        className={estilos["seccion"]}
        aria-pressed={elegida === null}
        onClick={() => {
          alElegir(null);
        }}
      >
        {textos.todo}
      </button>
      {secciones.map((s) => (
        <button
          key={s.id}
          type="button"
          className={estilos["seccion"]}
          aria-pressed={elegida === s.id}
          onClick={() => {
            alElegir(s.id);
          }}
        >
          {s.nombre}
        </button>
      ))}
    </div>
  );
}
