import type { MouseEvent } from "react";
import type { TextosDeVidriera } from "../../../../../src/capacidades/experiencia/vidriera/textos";
import type { VistaDeProducto } from "../../../../../src/capacidades/experiencia/vidriera/vista";
import estilos from "./PlantillaLibro.module.css";

/**
 * Un producto del Libro: nombre, descripción, guarnición y precio a la derecha (maqueta v4). El nombre es el enlace a la página del producto; con un toque común abre la tarjeta sin perder el lugar,
 * y Ctrl, Mayús, el botón del medio o «abrir en otra pestaña» siguen yendo a la página. El precio, «Agotado» y las líneas son la descripción del enlace (D9): se leen al llegar a él.
 */
export function ItemDelLibro({
  producto,
  textos,
  alAbrir,
  indice,
  nombreVisible,
  sinPrecio = false,
}: Readonly<{
  producto: VistaDeProducto;
  textos: TextosDeVidriera;
  alAbrir: (producto: VistaDeProducto) => void;
  indice: string;
  /** Dentro de una familia, el nombre que se ve en el enlace (el corto); sin él, el nombre completo. La dirección y el producto que se abre son siempre los del producto. */
  nombreVisible?: string;
  /** El precio ya lo dice el título de la familia (todos cuestan lo mismo): la línea no lo repite. */
  sinPrecio?: boolean;
}>) {
  const idPrecio = `${indice}-p`;
  const idAgotado = `${indice}-a`;
  const idDescripcion = `${indice}-d`;
  const idGuarnicion = `${indice}-g`;
  const describe = [
    ...(sinPrecio ? [] : [idPrecio]),
    ...(producto.agotado ? [idAgotado] : []),
    ...(producto.descripcion === null ? [] : [idDescripcion]),
    ...(producto.guarnicion === null ? [] : [idGuarnicion]),
  ].join(" ");

  function alTocar(evento: MouseEvent<HTMLAnchorElement>) {
    const comun =
      evento.button === 0 &&
      !evento.metaKey &&
      !evento.ctrlKey &&
      !evento.shiftKey &&
      !evento.altKey;
    if (evento.defaultPrevented || !comun) return;
    evento.preventDefault();
    // Safari no enfoca un enlace al tocarlo: se enfoca acá para que el foco vuelva a este ítem al cerrar.
    evento.currentTarget.focus();
    alAbrir(producto);
  }

  return (
    <li className={estilos["item"]}>
      <div className={estilos["itemTexto"]}>
        <a
          href={producto.href}
          className={estilos["itemEnlace"]}
          aria-describedby={describe}
          data-segmento={producto.segmento}
          onClick={alTocar}
        >
          {nombreVisible ?? producto.nombre}
        </a>
        {producto.descripcion === null ? null : (
          <p id={idDescripcion} className={estilos["descripcion"]}>
            {producto.descripcion}
          </p>
        )}
        {producto.guarnicion === null ? null : (
          <p id={idGuarnicion} className={estilos["descripcion"]}>
            {producto.guarnicion}
          </p>
        )}
        {producto.agotado ? (
          <p id={idAgotado} className={estilos["agotado"]}>
            {textos.agotado}
          </p>
        ) : null}
      </div>
      {sinPrecio ? null : (
        <p id={idPrecio} className={estilos["precio"]}>
          {producto.precioEnLista}
        </p>
      )}
    </li>
  );
}
