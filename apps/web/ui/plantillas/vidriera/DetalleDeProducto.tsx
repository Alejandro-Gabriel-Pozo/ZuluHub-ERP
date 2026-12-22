import type { TextosDeVidriera } from "../../../../../src/capacidades/experiencia/vidriera/textos";
import type {
  VistaDeGrupo,
  VistaDeProducto,
} from "../../../../../src/capacidades/experiencia/vidriera/vista";
import type { ReactNode } from "react";
import estilos from "./DetalleDeProducto.module.css";
import { EnlaceALaGuia } from "./EnlaceALaGuia.cliente";
import { FotoDeProducto } from "./FotoDeProducto.cliente";

/** El id de lo que describe la hoja o la página: el precio y el estado (`aria-describedby`, §3.2). */
export function idDelPrecioDe(producto: VistaDeProducto): string {
  return `pd-precio-${producto.segmento}`;
}

export type PropsDeDetalleDeProducto = Readonly<{
  producto: VistaDeProducto;
  textos: TextosDeVidriera;
  /** Nivel de los títulos de grupo: 2 en la página del producto (bajo el `h1`), 3 en la hoja (bajo su `h2`). */
  nivelDeTitulos: 2 | 3;
  /**
   * Abre la guía de opciones de la carta (dueño, 02/12/2026). Si viene, el enlace se dibuja UNA vez, debajo del último grupo del plato que tiene alguna opción con descripción; sin esto (la carta no
   * tiene guía, o es la Lista) no hay enlace.
   */
  alAbrirGuia?: () => void;
}>;

/** El título de una sección: el nivel lo decide quien contiene el detalle. Una etiqueta escrita por caso (no una variable). */
function Titulo({
  nivel,
  children,
  ...atributos
}: Readonly<{
  nivel: 2 | 3;
  className: string | undefined;
  "data-detalle"?: string;
  children: ReactNode;
}>) {
  return nivel === 2 ? <h2 {...atributos}>{children}</h2> : <h3 {...atributos}>{children}</h3>;
}

function Grupo({
  grupo,
  nivel,
  enlaceALaGuia,
}: Readonly<{ grupo: VistaDeGrupo; nivel: 2 | 3; enlaceALaGuia: ReactNode }>) {
  return (
    <section>
      <Titulo nivel={nivel} className={estilos["titulo"]} data-detalle="grupo">
        {grupo.titulo}
      </Titulo>
      <ul className={estilos["lista"]}>
        {grupo.opciones.map((opcion) => (
          <li key={opcion.nombre} className={estilos["renglon"]}>
            <span className={estilos["nombreDelRenglon"]} data-detalle="opcion">
              {opcion.nombre}
            </span>
            {opcion.recargo === null ? null : (
              <span className={estilos["importe"]}>{opcion.recargo}</span>
            )}
            {opcion.descripcion === null ? null : (
              <span className={estilos["descripcionDeOpcion"]}>{opcion.descripcion}</span>
            )}
          </li>
        ))}
      </ul>
      {enlaceALaGuia}
    </section>
  );
}

/** Si alguna opción del grupo tiene descripción. */
const tieneDescripcion = (grupo: VistaDeGrupo): boolean =>
  grupo.opciones.some((o) => o.descripcion !== null);

/**
 * Lo que muestra la tarjeta de un producto, en este orden (§3.1): foto, estado «Agotado», precio (o la lista
 * de precios por tamaño), descripción propia, grupos obligatorios (guarnición) y adicionales. Cada bloque que
 * falta NO se dibuja: ni marco vacío, ni «Sin descripción», ni una foto de relleno. El nombre es el título de
 * quien lo contiene (la hoja o la página).
 */
export function DetalleDeProducto({
  producto,
  textos,
  nivelDeTitulos,
  alAbrirGuia,
}: PropsDeDetalleDeProducto) {
  const grupos = [...producto.obligatorios, ...producto.adicionales];
  const ultimoConDescripcion = grupos.findLastIndex(tieneDescripcion);
  const enlace = (i: number): ReactNode =>
    alAbrirGuia === undefined || i !== ultimoConDescripcion ? null : (
      <EnlaceALaGuia texto={textos.guiaEnlace} alAbrir={alAbrirGuia} />
    );
  return (
    <div className={estilos["raiz"]}>
      {producto.foto === null ? null : (
        <FotoDeProducto foto={producto.foto} tamano="grande" decorativa={false} prioridad />
      )}
      <div id={idDelPrecioDe(producto)}>
        {producto.agotado ? <p className={estilos["agotado"]}>{textos.agotado}</p> : null}
        {producto.tamanos.length === 0 ? (
          <p className={estilos["precioUnico"]}>{producto.precioEnLista}</p>
        ) : (
          <section>
            <Titulo nivel={nivelDeTitulos} className={estilos["titulo"]}>
              {textos.precios}
            </Titulo>
            <ul className={estilos["lista"]}>
              {producto.tamanos.map((tamano) => (
                <li key={tamano.nombre} className={estilos["renglon"]}>
                  <span className={estilos["nombreDelRenglon"]}>{tamano.nombre}</span>
                  <span className={estilos["importe"]}>{tamano.precio}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
      {producto.descripcion === null ? null : (
        <p className={estilos["descripcion"]}>{producto.descripcion}</p>
      )}
      {grupos.map((grupo, i) => (
        <Grupo key={grupo.titulo} grupo={grupo} nivel={nivelDeTitulos} enlaceALaGuia={enlace(i)} />
      ))}
    </div>
  );
}
