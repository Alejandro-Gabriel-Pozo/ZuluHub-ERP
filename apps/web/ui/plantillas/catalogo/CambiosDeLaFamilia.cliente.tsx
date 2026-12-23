"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Aviso } from "../../componentes/Aviso";

/**
 * «Hay cambios sin guardar» en la ficha de una familia: el formulario de interruptores dice si lo que se ve difiere de lo guardado y el aviso lo lee junto a «Agregar producto», que está en otra parte de la
 * pantalla. Solo avisa: el enlace navega igual. Sin JavaScript no hay aviso.
 */
const ContextoDeCambios = createContext<Readonly<{ hay: boolean; avisar: (hay: boolean) => void }>>(
  {
    hay: false,
    avisar: () => undefined,
  },
);

export function ProveedorDeCambiosDeLaFamilia({ children }: Readonly<{ children: ReactNode }>) {
  const [hay, avisar] = useState(false);
  return <ContextoDeCambios value={{ hay, avisar }}>{children}</ContextoDeCambios>;
}

/** Lo usa el formulario: informa cada vez que pasa de tener cambios a no tenerlos, y al revés. */
export function useAvisarCambiosDeLaFamilia(hayCambios: boolean): void {
  const { avisar } = useContext(ContextoDeCambios);
  useEffect(() => {
    avisar(hayCambios);
  }, [avisar, hayCambios]);
}

export function AvisoDeCambiosDeLaFamilia({ texto }: Readonly<{ texto: string }>) {
  return useContext(ContextoDeCambios).hay ? <Aviso tono="aviso">{texto}</Aviso> : null;
}
