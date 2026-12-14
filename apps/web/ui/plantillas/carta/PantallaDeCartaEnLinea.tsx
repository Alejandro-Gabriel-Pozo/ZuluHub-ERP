import type { ReactNode } from "react";
import { Insignia } from "../../componentes/Insignia";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { PestanasDeSeccion, type PestanaDeSeccion } from "../../patrones/PestanasDeSeccion";
import { Pila } from "../../primitivas/Pila";
import { DireccionDeLaCarta } from "./DireccionDeLaCarta.cliente";
import { FormularioDeCartaEnLinea } from "./FormularioDeCartaEnLinea.cliente";
import { FormularioDeEstadoDeCarta } from "./FormularioDeEstadoDeCarta.cliente";
import estilos from "./PantallaDeCartaEnLinea.module.css";
import type { CartaEnLineaArmada } from "./modelo-de-carta-en-linea";

export type PropsDePantallaDeCartaEnLinea = Readonly<{
  carta: CartaEnLineaArmada;
  /** Guardar los textos, ya ligada a la carta, la sucursal y la versión que se vio. */
  accionDeGuardar: AccionDeFormulario;
  /** Poner en línea / sacar de línea, ya ligada a la carta, la sucursal, la versión y el estado que pide; `null` sin carta. */
  accionDeEstado: AccionDeFormulario | null;
  /** Los chips (DEC-CAT-048): «Portada», uno por sección con su cantidad de platos y «Nueva sección». Sin ninguno no se dibujan. */
  partes?: readonly PestanaDeSeccion[];
  /** Lo que se ve en el chip de una sección; sin él, la Portada. */
  seccion?: ReactNode;
}>;

/**
 * «Carta en línea» (C1; maqueta `carta-en-linea.html`): el estado, los textos, la dirección pública con su QR, cuántos productos salen (con los motivos de los que no) y, al final, el botón que la pone o
 * la saca de línea con su confirmación (DEC-CAT-047: lejos del alcance de un toque equivocado). Sin textos propios:
 * todos llegan resueltos. El `h1` lo pone el armazón. Arriba, el estado y «Ver» (la carta pública en otra pestaña) y debajo los chips, que funcionan como pestañas: cada uno cambia la pantalla entera
 * (DEC-CAT-048); la Portada es lo de siempre, y una sección muestra lo que llega en `seccion`.
 */
export function PantallaDeCartaEnLinea({
  carta,
  accionDeGuardar,
  accionDeEstado,
  partes = [],
  seccion,
}: PropsDePantallaDeCartaEnLinea) {
  return (
    <div className={estilos["raiz"]}>
      {carta.estado === null && carta.ver === null ? null : (
        <div className={estilos["cabecera"]}>
          {carta.estado === null ? null : (
            <Insignia tono={carta.estado.enLinea ? "exito" : "neutro"}>
              {carta.estado.texto}
            </Insignia>
          )}
          {carta.ver === null ? null : (
            <a
              className={`${estilos["secundario"]} ${estilos["ver"]}`}
              href={carta.ver.href}
              target="_blank"
              rel="noopener noreferrer"
            >
              {carta.ver.texto}
            </a>
          )}
        </div>
      )}
      {partes.length === 0 ? null : <PestanasDeSeccion pestanas={partes} />}
      {seccion === undefined ? (
        <Portada carta={carta} accionDeGuardar={accionDeGuardar} accionDeEstado={accionDeEstado} />
      ) : (
        seccion
      )}
    </div>
  );
}

/** La Portada: los datos del local, la dirección pública con su QR, cuántos productos salen y, al final, poner o sacar de línea (DEC-CAT-047). */
function Portada({
  carta,
  accionDeGuardar,
  accionDeEstado,
}: Pick<PropsDePantallaDeCartaEnLinea, "carta" | "accionDeGuardar" | "accionDeEstado">) {
  return (
    <>
      <FormularioDeCartaEnLinea formulario={carta.formulario} accion={accionDeGuardar} />
      {carta.direccion === null ? null : <DireccionDeLaCarta direccion={carta.direccion} />}
      <Pila separacion={2}>
        <p className={estilos["contador"]}>{carta.contador}</p>
        <ul className={estilos["motivos"]}>
          {carta.motivos.map((m) => (
            <li key={m.texto}>
              {m.texto} · {m.cantidad}
            </li>
          ))}
        </ul>
      </Pila>
      {carta.estado === null || carta.alternar === null || accionDeEstado === null ? null : (
        <FormularioDeEstadoDeCarta
          texto={carta.alternar.texto}
          accion={accionDeEstado}
          apagado={carta.alternar.apagado}
          peligro={carta.estado.enLinea}
          confirmacion={carta.alternar.confirmacion}
        />
      )}
    </>
  );
}
