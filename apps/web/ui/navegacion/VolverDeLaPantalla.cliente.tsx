"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { VolverConPalabra } from "../componentes/VolverConPalabra";
import { destinoDeVolver } from "./volver";

/**
 * «‹ Volver» junto al título (DEC-PAN-132; la palabra visible, DEC-PAN-142): un enlace al padre de la pantalla, según la tabla de `volver.ts`. Siempre a un destino fijo (no el historial): no conserva filtros ni página de la lista.
 * Si la pantalla no está en la tabla o todavía espera el aviso de datos sin guardar, no dibuja nada.
 */
export function VolverDeLaPantalla() {
  // Fuera de Next (pruebas del armazón) no hay ruta: no se dibuja nada.
  const ruta: string = usePathname() ?? "";
  const consulta = useSearchParams();
  const destino = destinoDeVolver(ruta, (nombre) => consulta.get(nombre));
  if (destino === null) return null;
  return <VolverConPalabra href={destino} delTitulo />;
}
