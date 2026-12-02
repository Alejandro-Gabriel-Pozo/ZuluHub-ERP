"use client";

import { createContext, useContext, type ReactNode } from "react";
import estilos from "./SucursalDelArmazon.module.css";

/**
 * El nombre de la sucursal con la que se trabaja, para las pantallas de operación cuyo total o cuyo cierre se decide mirando dónde se está (cobrar, emitir, cerrar caja; dueño, 02/12/2026).
 * Lo pone el armazón (que lo recibe del servidor) y lo leen las pantallas sin pasarlo de mano en mano. Sin armazón (una prueba, otra plantilla) no hay nombre y no se muestra nada.
 * Es solo para mostrar: la sucursal de cada operación la decide el servidor.
 */
const ContextoDeLaSucursal = createContext<string | null>(null);

export function ProveedorDeLaSucursal({
  nombre,
  children,
}: Readonly<{ nombre: string | null; children: ReactNode }>) {
  return <ContextoDeLaSucursal value={nombre}>{children}</ContextoDeLaSucursal>;
}

/** El nombre de la sucursal junto al importe o al botón que decide; nada si no hay. */
export function SucursalDelTotal() {
  const nombre = useContext(ContextoDeLaSucursal);
  if (nombre === null) return null;
  return (
    <span className={estilos["nombre"]} data-sucursal-del-total>
      {nombre}
    </span>
  );
}
