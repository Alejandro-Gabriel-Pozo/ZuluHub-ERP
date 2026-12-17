import { FormularioDeExcepciones } from "./FormularioDeExcepciones.cliente";
import type { VistaDeExcepciones } from "./modelo-de-excepciones";
import estilos from "./PantallaDeExcepciones.module.css";

export type PropsDePantallaDeExcepciones = Readonly<{
  vista: VistaDeExcepciones;
  textos: Readonly<{
    fecha: string;
    aplicar: string;
    articulo: string;
    deposito: string;
    existencia: string;
    vacio: string;
  }>;
}>;

/**
 * «Excepciones» (DEC-STK-025): el día elegido y una tarjeta por artículo que quedó en negativo (cuál, en qué depósito y cuánto existe). Es para mirar: no guarda nada ni cambia el control ni las
 * ventas. Los textos llegan resueltos.
 */
export function PantallaDeExcepciones({ vista, textos }: PropsDePantallaDeExcepciones) {
  return (
    <div className={estilos["raiz"]}>
      <FormularioDeExcepciones
        key={vista.fecha}
        accion={vista.accion}
        fecha={vista.fecha}
        textos={{ fecha: textos.fecha, aplicar: textos.aplicar }}
      />
      {vista.filas.length === 0 ? (
        <p className={estilos["suave"]}>{textos.vacio}</p>
      ) : (
        <ul className={estilos["lista"]} aria-label={textos.articulo}>
          {vista.filas.map((fila) => (
            <li key={fila.id} className={estilos["tarjeta"]}>
              <strong className={estilos["titulo"]}>{fila.nombre}</strong>
              <dl className={estilos["datos"]}>
                <div>
                  <dt>{textos.deposito}</dt>
                  <dd>{fila.deposito}</dd>
                </div>
                <div>
                  <dt>{textos.existencia}</dt>
                  <dd>{fila.existencia}</dd>
                </div>
              </dl>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
