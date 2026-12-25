"use client";

import { createContext, type ReactNode } from "react";

/** A cuántas sucursales alcanza lo que se guarde desde las ventanas que envuelve («Se aplica a 2 sucursales.», maqueta «Tarifas»). `null`: a ninguna otra. */
export const ContextoDeAlcance = createContext<string | null>(null);

export function AvisoDeAlcance({
  aviso,
  children,
}: Readonly<{ aviso: string | null; children: ReactNode }>) {
  return <ContextoDeAlcance value={aviso}>{children}</ContextoDeAlcance>;
}
