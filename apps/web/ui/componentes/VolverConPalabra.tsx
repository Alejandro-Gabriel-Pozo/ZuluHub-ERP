import { texto } from "../../../../src/capacidades/vocabulario/vocabulario";
import { Icono } from "../iconos/Icono";
import estilos from "./VolverConPalabra.module.css";

export type PropsDeVolverConPalabra = Readonly<
  {
    /** Nombre accesible cuando dice más que la palabra («Volver a la lista»); tiene que empezar con ella. Sin esto, la nombra la palabra visible. */
    etiqueta?: string | undefined;
    /** Solo la flecha del título: con ella el encabezado del celular baja el título (`PlantillaOperacion.module.css`). */
    delTitulo?: boolean;
  } & ({ href: string } | { alTocar: () => void; deshabilitado?: boolean })
>;

/**
 * «‹ Volver»: la flecha con la palabra visible (DEC-PAN-142 y DEC-PAN-144). El único dibujo de «volver» de las pantallas: un enlace cuando lleva a una dirección, un botón cuando hace algo en la
 * misma pantalla. Un solo control, del alto táctil, sin recuadro.
 */
export function VolverConPalabra(props: PropsDeVolverConPalabra) {
  const contenido = (
    <>
      <Icono clave="atras" tamano="grande" decorativo />
      {texto({}, "ventas.ticket.volver")}
    </>
  );
  const comunes = {
    className: estilos["volver"],
    "aria-label": props.etiqueta,
    "data-volver": props.delTitulo === true ? "" : undefined,
  };
  return "href" in props ? (
    <a {...comunes} href={props.href}>
      {contenido}
    </a>
  ) : (
    <button {...comunes} type="button" disabled={props.deshabilitado} onClick={props.alTocar}>
      {contenido}
    </button>
  );
}
