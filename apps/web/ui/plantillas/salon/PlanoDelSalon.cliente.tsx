"use client";

import { useSyncExternalStore } from "react";
import { Boton } from "../../componentes/Boton.cliente";
import { Insignia } from "../../componentes/Insignia";
import estilos from "./PlanoDelSalon.module.css";
import { PlanoDeMesas } from "./PlanoDeMesas.cliente";
import type { PlanoDelSalonArmado } from "./modelo-del-mapa";
import { girarElPlano } from "./modelo-del-plano";
import {
  guardarLaOrientacion,
  leerLaOrientacion,
  orientacionDelServidor,
  suscribirseALaOrientacion,
} from "./orientacion-guardada";

export type PropsDePlanoDelSalon = Readonly<{ vivo: PlanoDelSalonArmado }>;

/**
 * El plano del salón con las mesas en su lugar y su estado (etapa 1 del plano vivo; maqueta «Armar el salón», vista del mozo). Cada mozo elige desde qué lado mira el salón: el plano gira en pasos de 90° y los números no giran.
 * La orientación se recuerda en este dispositivo (`orientacion-guardada.ts`) y es solo de pantalla; el primer dibujo es siempre el de orientación 0 (el mismo en el servidor y en el navegador) y la elegida se aplica al montar.
 * Tocar una mesa lleva a su ficha, como la tarjeta; para el lector de pantalla y el teclado el plano es solo visual (`soloVisual`): las tarjetas de abajo dicen lo mismo y ya son accesibles, y así no hay dos enlaces a la misma mesa. Los textos llegan resueltos; el estado nunca se dice solo con color (forma del trazo, texto para el lector de pantalla y leyenda con texto).
 */
export function PlanoDelSalon({ vivo }: PropsDePlanoDelSalon) {
  const giro = useSyncExternalStore(
    suscribirseALaOrientacion,
    leerLaOrientacion,
    orientacionDelServidor,
  );
  return (
    <div className={estilos["raiz"]}>
      <PlanoDeMesas plano={girarElPlano(vivo.plano, giro)} soloVisual />
      <ul className={estilos["leyenda"]} aria-hidden="true">
        {vivo.leyenda.map((l) => (
          <li key={l.estado}>
            <Insignia tono={l.tono}>{l.texto}</Insignia>
          </li>
        ))}
      </ul>
      {/* Después del plano: se elige una vez por dispositivo, y las mesas van primero. */}
      <div className={estilos["orientacion"]} role="group" aria-label={vivo.rotuloDeOrientacion}>
        {vivo.orientaciones.map((o) => (
          <Boton
            key={o.giro}
            variante="secundaria"
            presionado={o.giro === giro}
            alTocar={() => {
              guardarLaOrientacion(o.giro);
            }}
          >
            {o.texto}
          </Boton>
        ))}
      </div>
    </div>
  );
}
