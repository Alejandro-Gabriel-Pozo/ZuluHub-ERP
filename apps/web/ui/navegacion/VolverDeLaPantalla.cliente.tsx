"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { VolverConPalabra } from "../componentes/VolverConPalabra";
import { destinoDeVolver } from "./volver";

/** Las áreas donde la flecha ya está puesta; crece con cada tanda hasta cubrir toda la tabla. */
const AREAS_CON_VOLVER: readonly string[] = [
  "caja",
  "catalogo",
  "compras",
  "configuracion-fiscal",
  "cuenta",
  "facturacion",
];

/**
 * «‹ Volver» junto al título (DEC-PAN-132; la palabra visible, DEC-PAN-142): un enlace al padre de la pantalla, según la tabla de `volver.ts`. Siempre a un destino fijo (no el historial): no conserva filtros ni página de la lista.
 * Si la pantalla no está en la tabla o su área todavía no la lleva, no dibuja nada.
 */
export function VolverDeLaPantalla() {
  // Fuera de Next (pruebas del armazón) no hay ruta: no se dibuja nada.
  const ruta: string = usePathname() ?? "";
  const consulta = useSearchParams();
  if (!AREAS_CON_VOLVER.includes(ruta.split("/")[1] ?? "")) return null;
  const destino = destinoDeVolver(ruta, (nombre) => consulta.get(nombre));
  if (destino === null) return null;
  return <VolverConPalabra href={destino} delTitulo />;
}
