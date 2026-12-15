"use client";

import { useState, type ReactNode } from "react";
import { Boton } from "../../componentes/Boton.cliente";
import estilos from "./Reservas.module.css";

/**
 * «Ver también los levantados» de la pantalla «Bloqueos»: un botón que se enciende y se apaga y muestra u oculta las tarjetas de los bloqueos ya levantados (la lista las trae todas; los
 * levantados nacen ocultos). Sin estado en el servidor ni en la dirección: es solo cómo se ve la lista.
 */
export function FiltroDeLevantados({
  etiqueta,
  children,
}: Readonly<{ etiqueta: string; children: ReactNode }>) {
  const [verlos, setVerlos] = useState(false);
  return (
    <>
      <div>
        <Boton variante="secundaria" presionado={verlos} alTocar={() => setVerlos(!verlos)}>
          {etiqueta}
        </Boton>
      </div>
      <div className={estilos["con-filtro"]} data-ver-levantados={verlos ? "si" : "no"}>
        {children}
      </div>
    </>
  );
}
