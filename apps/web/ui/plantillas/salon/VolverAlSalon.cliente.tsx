"use client";

import { useRouter } from "next/navigation";
import { BotonIcono } from "../../componentes/BotonIcono";
import { RUTA_DEL_SALON } from "./rutas-del-salon";

/** La flecha «‹» de la ficha de la mesa (DEC-PAN-132), como la de la ficha del ticket: vuelve al mapa del salón. Solo navega. */
export function VolverAlSalon({ etiqueta }: Readonly<{ etiqueta: string }>) {
  const router = useRouter();
  return (
    <div>
      <BotonIcono
        etiqueta={etiqueta}
        icono="atras"
        alTocar={() => {
          router.push(RUTA_DEL_SALON);
        }}
      />
    </div>
  );
}
