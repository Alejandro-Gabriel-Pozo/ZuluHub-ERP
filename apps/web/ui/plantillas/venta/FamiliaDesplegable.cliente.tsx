"use client";

import type { ReactNode } from "react";
import estilos from "./VentaRapida.module.css";

export type PropsDeFamiliaDesplegable = Readonly<{
  /** El nombre de la familia: es dato del catálogo, no un texto de la pantalla (FAM-3). */
  nombre: string;
  abierta: boolean;
  alAlternar: () => void;
  /** Las tarjetas de los miembros (`<li>`), que cada pantalla arma con su propio comportamiento. */
  children: ReactNode;
}>;

/**
 * Un renglón del POS que se despliega (FAM-3): la familia con «Agrupar en el POS» encendido. Solo presentación: abre y cierra la lista de sus miembros; no agrega nada a la cuenta, ni cambia
 * precio ni stock. Se anuncia con `aria-expanded` (sin texto nuevo) y es un botón común, con el mismo alto táctil que una tarjeta.
 */
export function FamiliaDesplegable({
  nombre,
  abierta,
  alAlternar,
  children,
}: PropsDeFamiliaDesplegable) {
  return (
    <li className={estilos["renglonDeFamilia"]}>
      <button
        type="button"
        className={estilos["tarjeta"]}
        data-familia=""
        aria-expanded={abierta}
        onClick={alAlternar}
      >
        <span className={estilos["nombre"]}>{nombre}</span>
      </button>
      {abierta ? <ul className={estilos["grilla"]}>{children}</ul> : null}
    </li>
  );
}
