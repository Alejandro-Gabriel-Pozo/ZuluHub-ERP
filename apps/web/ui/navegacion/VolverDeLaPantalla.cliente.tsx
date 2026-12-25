"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { texto } from "../../../../src/capacidades/vocabulario/vocabulario";
import { Icono } from "../iconos/Icono";
import { destinoDeVolver } from "./volver";
import estilos from "./VolverDeLaPantalla.module.css";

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
  return (
    // `data-volver`: con él, el encabezado sabe que hay flecha y en el celular baja el título (`PlantillaOperacion.module.css`).
    <a className={estilos["volver"]} href={destino} data-volver="">
      <Icono clave="atras" tamano="grande" decorativo />
      {texto({}, "ventas.ticket.volver")}
    </a>
  );
}
