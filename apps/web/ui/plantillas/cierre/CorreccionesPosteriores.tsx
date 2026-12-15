import { useId } from "react";
import type { CorreccionPosteriorVista } from "./modelo-del-cierre";
import estilos from "./PantallaDelCierre.module.css";

/**
 * «Corrección posterior» (DEC-CAJ-115): lo que se registró DESPUÉS de cerrar la jornada, debajo de lo ya cerrado y sin tocarlo. Una tarjeta por diferencia: título, importe con signo, caja y medio,
 * motivo y quién y cuándo. Solo lectura (sin botones) y sin cuentas: nada suma a nada. Sin correcciones no se dibuja nada.
 */
export function CorreccionesPosteriores({
  titulo,
  correcciones,
}: Readonly<{ titulo: string; correcciones: readonly CorreccionPosteriorVista[] }>) {
  const idDelTitulo = useId();
  if (correcciones.length === 0) return null;
  return (
    <section aria-labelledby={idDelTitulo}>
      <h2 id={idDelTitulo} className={estilos["paso"]}>
        {titulo}
      </h2>
      <ul className={estilos["lista"]}>
        {correcciones.map((c) => (
          <li key={c.id} className={estilos["item"]}>
            <div className={estilos["tarjeta"]}>
              <span className={estilos["suave"]}>{c.titulo}</span>
              <strong className={estilos["monto"]}>{c.importe}</strong>
              <span>{c.donde}</span>
              <span className={estilos["suave"]}>{c.motivo}</span>
              {c.constancia === null ? null : (
                <span className={estilos["suave"]}>{c.constancia}</span>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
