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
    platosCompartidos: string;
  }>;
}>;

/**
 * «Excepciones» (DEC-STK-025): el día elegido y una tarjeta por artículo que quedó en negativo (cuál, en qué depósito y cuánto existe). Abajo, solo si los hay, los platos compartidos de tickets anulados (DEC-STK-031). Es para mirar: no guarda nada ni cambia el control ni las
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
        // El día está vacío solo si las DOS listas lo están.
        vista.platosCompartidos.length === 0 ? (
          <p className={estilos["suave"]}>{textos.vacio}</p>
        ) : null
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
      {vista.platosCompartidos.length === 0 ? null : (
        <section>
          <h2 className={estilos["titulo"]}>{textos.platosCompartidos}</h2>
          <ul className={estilos["lista"]} aria-label={textos.platosCompartidos}>
            {vista.platosCompartidos.map((plato) => (
              <li key={plato.id} className={estilos["tarjeta"]}>
                <strong className={estilos["titulo"]}>{plato.producto}</strong>
                {plato.href === null ? (
                  <span>{plato.ticket}</span>
                ) : (
                  <a className={estilos["enlace"]} href={plato.href}>
                    {plato.ticket}
                  </a>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
