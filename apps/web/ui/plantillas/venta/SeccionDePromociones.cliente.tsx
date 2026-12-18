"use client";

import { formatearImporte } from "../../patrones/formato-fiscal";
import estilos from "./VentaRapida.module.css";
import type { PromocionParaLaVenta } from "./modelo-de-venta-de-promocion";

export type PropsDeSeccionDePromociones = Readonly<{
  promociones: readonly PromocionParaLaVenta[];
  titulo: string;
  /** Hay un pedido en vuelo: no se abre otra hoja hasta que vuelva. */
  ocupado: boolean;
  alAbrir: (promocion: PromocionParaLaVenta) => void;
}>;

/**
 * La sección «Promociones» de la venta (E8-T10, PR-E1b): una tarjeta por promoción con su nombre y su precio, UNA sola vez cada una. La MISMA sección para el salón y el mostrador (una sola puerta):
 * quien la usa le pasa lo que el servidor ofrece (`promocionesParaVender`) y qué hacer al tocar una. Sin promociones no se dibuja. Nada se calcula acá: el precio es el del combo, tal cual lo trae el servidor.
 */
export function SeccionDePromociones({
  promociones,
  titulo,
  ocupado,
  alAbrir,
}: PropsDeSeccionDePromociones) {
  if (promociones.length === 0) return null;
  return (
    <section className={estilos["grupoDeProductos"]}>
      <h2 className={estilos["titulo"]}>{titulo}</h2>
      <ul className={estilos["grilla"]}>
        {promociones.map((p) => (
          <li key={p.id}>
            <button
              type="button"
              className={estilos["tarjeta"]}
              disabled={ocupado}
              onClick={() => {
                alAbrir(p);
              }}
            >
              <span className={estilos["nombre"]}>{p.nombre}</span>
              <span className={estilos["precio"]}>{formatearImporte(p.precio)}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
