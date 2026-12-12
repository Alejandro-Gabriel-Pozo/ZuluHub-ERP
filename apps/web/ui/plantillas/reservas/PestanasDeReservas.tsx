import type { PestanasArmadas } from "./modelo-de-reservas";
import estilos from "./Reservas.module.css";

/**
 * Las pestañas de Reservas: «Tipos de habitación» y «Habitaciones» como dos pantallas de una misma sección. Es navegación (enlaces; la actual lleva `aria-current`), no un panel que cambia
 * de contenido. Sin textos propios: llegan resueltos del modelo (`armarLasPestanas`). Sin pestañas (`null`: una sola pantalla a la vista) no dibuja nada.
 */
export function PestanasDeReservas({ pestanas }: Readonly<{ pestanas: PestanasArmadas | null }>) {
  if (pestanas === null) return null;
  return (
    <nav aria-label={pestanas.etiqueta}>
      <ul className={estilos["pestanas"]}>
        {pestanas.items.map((item) => (
          <li key={item.href}>
            <a
              className={estilos["pestana"]}
              href={item.href}
              aria-current={item.actual ? "page" : undefined}
            >
              {item.texto}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
