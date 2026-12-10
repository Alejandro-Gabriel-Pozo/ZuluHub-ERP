"use client";

import type { ReactNode } from "react";
import estilos from "./VentaRapida.module.css";

export type PropsDeFamiliaDesplegable = Readonly<{
  /** El nombre de la familia: es dato del catálogo, no un texto de la pantalla (FAM-3). */
  nombre: string;
  /** El precio cuando todos sus productos valen lo mismo; `null`: la tarjeta no lo dice (el de cada uno se ve al abrir). */
  precio: string | null;
  abierta: boolean;
  alAlternar: () => void;
  /** Las tarjetas de los miembros (`<li>`), que cada pantalla arma con su propio comportamiento. */
  children: ReactNode;
}>;

/**
 * Un renglón del POS que se despliega (FAM-3): la familia con «Agrupar en el POS» encendido. Solo presentación: abre y cierra la lista de sus miembros; no agrega nada a la cuenta, ni cambia
 * precio ni stock. Cerrada es una tarjeta más de la sección (mismo tamaño y estilo, con la flecha de la maqueta `familias.html`, que es decorativa); se anuncia con `aria-expanded` (sin texto nuevo). Abierta
 * ocupa el ancho de la sección y muestra debajo a sus productos.
 */
export function FamiliaDesplegable({
  nombre,
  precio,
  abierta,
  alAlternar,
  children,
}: PropsDeFamiliaDesplegable) {
  return (
    <li className={estilos["renglonDeFamilia"]} data-abierta={abierta ? "" : undefined}>
      <button
        type="button"
        className={estilos["tarjeta"]}
        data-familia=""
        aria-expanded={abierta}
        onClick={alAlternar}
      >
        <span className={estilos["nombre"]}>{nombre}</span>
        {precio === null ? null : <span className={estilos["precio"]}>{precio}</span>}
        <span className={estilos["indicador"]} aria-hidden="true">
          {abierta ? "\u25B4" : "\u25BE"}
        </span>
      </button>
      {abierta ? <ul className={estilos["grilla"]}>{children}</ul> : null}
    </li>
  );
}
