"use client";

import { VolverConPalabra } from "../../componentes/VolverConPalabra";

/** «‹ Volver» desde «Cuenta de la estadía»: la pieza común, del lado del navegador (su variante de botón no puede entrar en una página de servidor). */
export function VolverALaReserva({ href }: Readonly<{ href: string }>) {
  return <VolverConPalabra href={href} />;
}
