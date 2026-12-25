"use client";

import { useRouter } from "next/navigation";
import { VolverConPalabra } from "../../componentes/VolverConPalabra";
import { RUTA_DEL_SALON } from "./rutas-del-salon";

/** «‹ Volver» de la ficha de la mesa (DEC-PAN-132 y 144), como la de la ficha del ticket: vuelve al mapa del salón. Solo navega. */
export function VolverAlSalon() {
  const router = useRouter();
  return (
    <div>
      <VolverConPalabra
        alTocar={() => {
          router.push(RUTA_DEL_SALON);
        }}
      />
    </div>
  );
}
