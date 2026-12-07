import estilos from "./PestanasDeSeccion.module.css";

/** Una pestaña de sección: adónde lleva, su texto ya resuelto y si es la pantalla actual. */
export type PestanaDeSeccion = Readonly<{ href: string; texto: string; actual: boolean }>;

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
            className={estilos["pestana"]}
            href={p.href}
            {...(p.actual ? { "aria-current": "page" as const } : {})}
          >
            {p.texto}
          </a>
        </li>
      ))}
    </ul>
  );
}
