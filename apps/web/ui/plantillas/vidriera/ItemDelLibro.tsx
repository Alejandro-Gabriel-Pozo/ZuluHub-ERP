import type { MouseEvent } from "react";
import type { TextosDeVidriera } from "../../../../../src/capacidades/experiencia/vidriera/textos";
import type { VistaDeProducto } from "../../../../../src/capacidades/experiencia/vidriera/vista";
import estilos from "./PlantillaLibro.module.css";

/**
 * La tarjeta es un `<dialog>` modal (`showModal`): sin eso (un navegador viejo) el toque no puede abrirla y el enlace sigue a la página del producto, que existe y anda. Se detecta la capacidad, no la versión.
 */
export const tarjetaSePuedeAbrir = (): boolean =>
  typeof HTMLDialogElement !== "undefined" &&
  typeof HTMLDialogElement.prototype.showModal === "function";

/**
 * Un toque común en el enlace de un producto abre su tarjeta sin perder el lugar; Ctrl, Mayús, Alt, Cmd o el botón del medio dejan que el enlace siga a la página (una sola regla para el ítem y la tabla de la familia).
 */
export function alTocarElProducto(
  evento: MouseEvent<HTMLAnchorElement>,
  producto: VistaDeProducto,
  alAbrir: (producto: VistaDeProducto) => void,
) {
  const comun =
    evento.button === 0 && !evento.metaKey && !evento.ctrlKey && !evento.shiftKey && !evento.altKey;
  if (evento.defaultPrevented || !comun || !tarjetaSePuedeAbrir()) return;
  evento.preventDefault();
  // Safari no enfoca un enlace al tocarlo: se enfoca acá para que el foco vuelva a este ítem al cerrar.
  evento.currentTarget.focus();
  alAbrir(producto);
}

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
  lineaDeMedidas,
}: Readonly<{
  producto: VistaDeProducto;
  textos: TextosDeVidriera;
  alAbrir: (producto: VistaDeProducto) => void;
  indice: string;
  /** Dentro de una familia, el nombre que se ve en el enlace (el corto); sin él, el nombre completo. La dirección y el producto que se abre son siempre los del producto. */
  nombreVisible?: string;
  /** Familia con más de 3 medidas (lista): «Chico $ 3.000 · Mediano $ 3.800 …» debajo del nombre, en el lugar del precio de la derecha. */
  lineaDeMedidas?: string;
}>) {
  const idPrecio = `${indice}-p`;
  const idAgotado = `${indice}-a`;
  const idDescripcion = `${indice}-d`;
  const idGuarnicion = `${indice}-g`;
  const idMedidas = `${indice}-m`;
  const describe = [
    lineaDeMedidas === undefined ? idPrecio : idMedidas,
    ...(producto.agotado ? [idAgotado] : []),
    ...(producto.descripcion === null ? [] : [idDescripcion]),
    ...(producto.guarnicion === null ? [] : [idGuarnicion]),
  ].join(" ");

  return (
    <li className={estilos["item"]}>
      <div className={estilos["itemTexto"]}>
        <a
          href={producto.href}
          className={estilos["itemEnlace"]}
          aria-describedby={describe}
          data-segmento={producto.segmento}
          onClick={(evento) => {
            alTocarElProducto(evento, producto, alAbrir);
          }}
        >
          {nombreVisible ?? producto.nombre}
        </a>
        {lineaDeMedidas === undefined ? null : (
          <p id={idMedidas} className={estilos["descripcion"]}>
            {lineaDeMedidas}
          </p>
        )}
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
      {lineaDeMedidas !== undefined ? null : (
        <p id={idPrecio} className={estilos["precio"]}>
          {producto.precioEnLista}
        </p>
      )}
    </li>
  );
}
