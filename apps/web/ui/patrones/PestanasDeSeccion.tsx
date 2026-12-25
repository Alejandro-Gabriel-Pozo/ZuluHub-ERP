import estilos from "./PestanasDeSeccion.module.css";

/** Una pestaña de sección: adónde lleva, su texto ya resuelto, si es la pantalla actual y, si la tiene, una cantidad que se muestra al lado (los platos de una sección de la carta). */
export type PestanaDeSeccion = Readonly<{
  href: string;
  texto: string;
  actual: boolean;
  cantidad?: number;
  /** No es una pantalla de la sección sino una acción al final de la fila («Nueva sección»): se ve como botón, no como pestaña. */
  accion?: boolean;
}>;

/**
 * Las pestañas de una sección con varias pantallas (configuración de caja, Stock): cada una es un enlace a su pantalla y la actual se marca con `aria-current`. Los textos llegan resueltos (son los de los
 * títulos de cada pantalla). Una sola copia del aspecto y del marcado, que antes repetían `PestanasDeCaja` y `PestanasDeStock` con el mismo CSS.
 */
export function PestanasDeSeccion({
  pestanas,
}: Readonly<{ pestanas: readonly PestanaDeSeccion[] }>) {
  return (
    <ul className={estilos["pestanas"]}>
      {pestanas.map((p) => (
        <li key={p.href}>
          <a
            className={estilos[p.accion === true ? "accion" : "pestana"]}
            href={p.href}
            {...(p.actual ? { "aria-current": "page" as const } : {})}
          >
            {p.texto}
            {p.cantidad === undefined ? null : (
              <span className={estilos["cantidad"]}>{p.cantidad}</span>
            )}
          </a>
        </li>
      ))}
    </ul>
  );
}
