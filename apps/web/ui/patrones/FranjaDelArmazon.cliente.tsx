"use client";

import { createContext, type ReactNode } from "react";

/** ¿El armazón ya pone la franja «Sin conexión»? Adentro, las pantallas no repiten la suya (salía dos veces y empujaba el cobro). */
export const YaHayFranja = createContext(false);

export function ConFranjaDelArmazon({ children }: Readonly<{ children: ReactNode }>) {
  return <YaHayFranja value>{children}</YaHayFranja>;
}
