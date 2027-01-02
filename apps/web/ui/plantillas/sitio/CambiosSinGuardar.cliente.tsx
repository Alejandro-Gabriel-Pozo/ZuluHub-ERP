"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Boton } from "../../componentes/Boton.cliente";
import { Texto } from "../../primitivas/Texto";

/**
 * Publicar muestra afuera lo GUARDADO. Con algo escrito sin guardar, el botón se apaga y dice por qué: si no, se creería publicado lo que está en pantalla.
 * Dejar de publicar no pasa por acá: sacar el sitio no espera. Sin JavaScript no hay nada que seguir y los botones quedan como vienen.
 */
const Cambios = createContext<Readonly<{ hay: boolean; avisar: (hay: boolean) => void }>>({
  hay: false,
  avisar: () => undefined,
});

export function SeguirLosCambios({ children }: Readonly<{ children: ReactNode }>) {
  const [hay, avisar] = useState(false);
  return <Cambios value={{ hay, avisar }}>{children}</Cambios>;
}

export function useAvisarSiHayCambios(hay: boolean): void {
  const { avisar } = useContext(Cambios);
  useEffect(() => {
    avisar(hay);
  }, [hay, avisar]);
}

export function SoloSiEstaGuardado({
  rotulo,
  aviso,
  children,
}: Readonly<{ rotulo: string; aviso: string; children: ReactNode }>) {
  const { hay } = useContext(Cambios);
  if (!hay) return children;
  return (
    <>
      <Texto>{aviso}</Texto>
      <Boton deshabilitado>{rotulo}</Boton>
    </>
  );
}
