"use client";

import { createContext, useContext, type ReactNode } from "react";
import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import { formatearImporte } from "../../patrones/formato-fiscal";
import estilos from "./PantallaDelCierre.module.css";

type Total = Readonly<{ moneda: string; monto: string }> | null;

const Contexto = createContext<Total>(null);

/** La página declara acá el total ya sumado por el servidor; la pantalla lo muestra aparte del arqueo. */
export function ProveedorDeCargadoAHabitaciones({
  total,
  children,
}: Readonly<{ total: Total; children: ReactNode }>) {
  return <Contexto value={total}>{children}</Contexto>;
}

/** «Cargado a habitaciones»: informa lo que no está en la caja porque se cobra con la estadía. Sin total, no se muestra. */
export function CargadoAHabitaciones() {
  const total = useContext(Contexto);
  if (total === null) return null;
  return (
    <div className={estilos["renglon"]}>
      <span>{texto({}, "cierre.cargado_a_habitaciones")}</span>
      <strong className={estilos["monto"]}>{formatearImporte(total.monto)}</strong>
    </div>
  );
}
