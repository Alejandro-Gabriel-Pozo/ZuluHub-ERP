"use client";

import { useRouter } from "next/navigation";
import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import { BotonIcono } from "../../componentes/BotonIcono";
import { RUTA_DEL_SALON } from "./rutas-del-salon";

/** La flecha «‹» de la ficha de la mesa (DEC-PAN-132), como la de la ficha del ticket: vuelve al mapa del salón. Solo navega. */
export function VolverAlSalon() {
  const router = useRouter();
  return (
    <div>
      <BotonIcono
        etiqueta={texto({}, "ventas.ticket.volver")}
        icono="atras"
        alTocar={() => {
          router.push(RUTA_DEL_SALON);
        }}
      />
    </div>
  );
}
