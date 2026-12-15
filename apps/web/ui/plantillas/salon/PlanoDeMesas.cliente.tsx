"use client";

import { useId } from "react";
import { SoloLector } from "../../primitivas/SoloLector";
import { aplicarEstilos } from "../../primitivas/aplicar-estilos";
import { CuerpoDeUnaFigura, PatronDeRayas, UNIDAD } from "./DibujoDelPlano";
import estilos from "./PlanoDeMesas.module.css";
import type { MesaDelPlano, PlanoArmado } from "./modelo-del-plano";

export type PropsDePlanoDeMesas = Readonly<{
  plano: PlanoArmado;
  /** El plano es una ayuda visual que repite una lista que ya está en la pantalla (el salón): se oculta para el lector de pantalla y sus enlaces quedan fuera del orden del teclado (la lista los ofrece). */
  soloVisual?: boolean;
}>;

/**
 * Las figuras del salón (barra, paredes, puerta, cocina, columnas) detrás de las mesas: un dibujo del plano visto desde arriba, solo visual (sin texto ni enlaces). Se dibujan en las casillas SIN girar y el grupo gira con el plano
 * (`giro`), así la puerta y la barra miran para donde mira el mozo; el dibujo ocupa todo el marco y la mesa queda encima.
 */
function Figuras({ plano }: Readonly<{ plano: PlanoArmado }>) {
  const idDeRayas = `rayas-${useId().replaceAll(":", "")}`;
  const giro = plano.giro ?? 0;
  const alLado = giro === 90 || giro === 270;
  const columnas = alLado ? plano.filas : plano.columnas;
  const filas = alLado ? plano.columnas : plano.filas;
  const ancho = columnas * UNIDAD;
  const alto = filas * UNIDAD;
  const vw = alLado ? alto : ancho;
  const vh = alLado ? ancho : alto;
  return (
    <li className={estilos["figuras"]} aria-hidden="true">
      <svg
        viewBox={`0 0 ${String(vw)} ${String(vh)}`}
        preserveAspectRatio="none"
        focusable="false"
        aria-hidden="true"
      >
        <PatronDeRayas id={idDeRayas} />
        <g
          transform={`translate(${String(vw / 2)} ${String(vh / 2)}) rotate(${String(giro)}) translate(${String(-ancho / 2)} ${String(-alto / 2)})`}
        >
          {(plano.figuras ?? []).map((f) => (
            <g
              key={f.clave}
              transform={`translate(${String((f.casilla.columna - 1) * UNIDAD)} ${String((f.casilla.fila - 1) * UNIDAD)})`}
            >
              <CuerpoDeUnaFigura
                tipo={f.tipo}
                ancho={f.casilla.ancho}
                alto={f.casilla.alto}
                idDeRayas={idDeRayas}
              />
            </g>
          ))}
        </g>
      </svg>
    </li>
  );
}

const porcentaje = (n: number): string => `${String(n)}%`;

function Mesa({ mesa, soloVisual }: Readonly<{ mesa: MesaDelPlano; soloVisual: boolean }>) {
  const contenido = (
    <>
      <SoloLector>{mesa.nombre}</SoloLector>
      {mesa.forma === "REDONDA" ? (
        <svg
          className={estilos["elipse"]}
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
          focusable="false"
        >
          <ellipse cx="50" cy="50" rx="50" ry="50" />
        </svg>
      ) : null}
      <span className={estilos["numero"]} aria-hidden="true">
        {mesa.numero}
      </span>
    </>
  );
  return (
    <li
      className={estilos["mesa"]}
      data-forma={mesa.forma}
      data-borrador={mesa.borrador ? "si" : "no"}
      data-desactivada={mesa.desactivada ? "si" : "no"}
      data-estado={mesa.estado ?? undefined}
      ref={(elemento) => {
        aplicarEstilos(elemento, {
          "--izquierda": porcentaje(mesa.izquierda),
          "--arriba": porcentaje(mesa.arriba),
          "--ancho": porcentaje(mesa.ancho),
          "--alto": porcentaje(mesa.alto),
        });
      }}
    >
      {mesa.href === null ? (
        <span className={estilos["contenido"]}>{contenido}</span>
      ) : (
        <a className={estilos["contenido"]} href={mesa.href} tabIndex={soloVisual ? -1 : undefined}>
          {contenido}
        </a>
      )}
    </li>
  );
}

/**
 * El mapa chico del salón (S-1b; maqueta `mesas.html`, aprobada el 09/11/2026): una cuadrícula de 14 × 9 con cada mesa activa dibujada en su casilla, con su forma y su tamaño. Solo dibuja lo que
 * llega armado (`modelo-del-plano.ts`): no arrastra, no valida y no dice si algo «entra» o «se pisa» (lo decide el servidor al guardar). Accesible: es una lista rotulada «Plano»; cada
 * mesa dice su nombre («Mesa 7») al lector de pantalla y su número a la vista, y el borrador del formulario se distingue por el trazo punteado y no solo por el color. Si la mesa tiene
 * `href` es un enlace (teclado y toque); si no, texto. Las medidas se aplican por CSSOM (`aplicarEstilos`), nunca con `style=`.
 */
export function PlanoDeMesas({ plano, soloVisual = false }: PropsDePlanoDeMesas) {
  const idDeLaEtiqueta = useId();
  return (
    <div className={estilos["raiz"]} aria-hidden={soloVisual ? "true" : undefined}>
      <span id={idDeLaEtiqueta} className={estilos["etiqueta"]}>
        {plano.etiqueta}
      </span>
      <ul
        className={estilos["plano"]}
        aria-labelledby={idDeLaEtiqueta}
        ref={(elemento) => {
          aplicarEstilos(elemento, {
            "--columnas": String(plano.columnas),
            "--filas": String(plano.filas),
          });
        }}
      >
        {plano.figuras !== undefined && plano.figuras.length > 0 ? <Figuras plano={plano} /> : null}
        {plano.mesas.map((mesa) => (
          <Mesa key={mesa.clave} mesa={mesa} soloVisual={soloVisual} />
        ))}
      </ul>
    </div>
  );
}
