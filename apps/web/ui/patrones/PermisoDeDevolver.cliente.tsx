"use client";

import { createContext, useContext, type ReactNode } from "react";

/**
 * Si la persona puede devolver plata y, si no, qué permiso pedir (DEC-PAN-138): lo pone la página (que lo pregunta al servidor) y lo leen los botones que devuelven, sin pasarlo de mano en mano.
 * Sin proveedor (una prueba, otra pantalla) no se apaga nada: el servidor decide al enviar, como siempre.
 */
type Permiso = Readonly<{ permitida: boolean; motivo: string | null }>;

const Contexto = createContext<Permiso>({ permitida: true, motivo: null });

export function ProveedorDelPermisoDeDevolver({
  permiso,
  children,
}: Readonly<{ permiso: Permiso; children: ReactNode }>) {
  return <Contexto value={permiso}>{children}</Contexto>;
}

export function usePermisoDeDevolver(): Permiso {
  return useContext(Contexto);
}
