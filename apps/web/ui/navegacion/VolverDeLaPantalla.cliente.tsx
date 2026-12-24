"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { texto } from "../../../../src/capacidades/vocabulario/vocabulario";
import { Icono } from "../iconos/Icono";
import { destinoDeVolver } from "./volver";
import estilos from "./VolverDeLaPantalla.module.css";

/**
 * La flecha «‹» junto al título (DEC-PAN-132): un enlace al padre de la pantalla, según la tabla de `volver.ts`. Siempre a un destino fijo (no el historial): no conserva filtros ni página de la lista.
 * Si la pantalla no está en la tabla, no dibuja nada.
 */
export function VolverDeLaPantalla() {
  // Fuera de Next (pruebas del armazón) no hay ruta: no se dibuja nada.
  const ruta: string = usePathname() ?? "";
  const consulta = useSearchParams();
  const destino = destinoDeVolver(ruta, (nombre) => consulta.get(nombre));
  if (destino === null) return null;
  return (
    <a className={estilos["volver"]} href={destino} aria-label={texto({}, "ventas.ticket.volver")}>
      <Icono clave="atras" tamano="grande" decorativo />
    </a>
  );
}
