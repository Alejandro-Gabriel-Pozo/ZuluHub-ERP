import { EnlaceDeAccion } from "../../../componentes/EnlaceDeAccion";
import { Insignia } from "../../../componentes/Insignia";
import { SelectorDeDeposito } from "../lectura/SelectorDeDeposito";
import type { VistaDeValorizado } from "./modelo-de-valorizado";
import estilos from "./PantallaDeValorizado.module.css";

export type PropsDePantallaDeValorizado = Readonly<{
  vista: VistaDeValorizado;
  textos: Readonly<{
    depositos: string;
    total: string;
    existencia: string;
    costoPorUnidad: string;
    valor: string;
    sinCosto: string;
    siguiente: string;
  }>;
  /** El enlace que baja el Excel; `null` sin permiso (la descarga vuelve a pedirlo en el servidor). */
  exportar: Readonly<{ href: string; texto: string }> | null;
}>;

/**
 * «Valorizado» de la sucursal (DEC-STK-009): el selector de depósitos, el total del elegido y una tarjeta por artículo con su existencia, su costo por unidad y su valor. Lo que no tiene costo lleva
 * «Sin costo» con sus unidades y no muestra costo ni valor; con unidades sin costo el total lleva la misma marca, porque no las incluye. Los textos llegan resueltos. Solo lectura.
 */
export function PantallaDeValorizado({ vista, textos, exportar }: PropsDePantallaDeValorizado) {
  return (
    <div className={estilos["raiz"]}>
      <SelectorDeDeposito rotulo={textos.depositos} opciones={vista.opciones} />
      <p className={estilos["total"]}>
        <span>{textos.total}</span>
        <strong className={estilos["importe"]}>{vista.total}</strong>
        {vista.totalIncompleto ? <Insignia tono="peligro">{textos.sinCosto}</Insignia> : null}
      </p>
      {exportar === null ? null : (
        <div>
          <EnlaceDeAccion href={exportar.href} variante="secundaria">
            {exportar.texto}
          </EnlaceDeAccion>
        </div>
      )}
      <ul className={estilos["lista"]}>
        {vista.filas.map((fila) => (
          <li key={fila.id} className={estilos["tarjeta"]}>
            <strong className={estilos["titulo"]}>{fila.titulo}</strong>
            <dl className={estilos["datos"]}>
              <div>
                <dt>{textos.existencia}</dt>
                <dd>{fila.existencia}</dd>
              </div>
              {fila.costo === null ? null : (
                <div>
                  <dt>{textos.costoPorUnidad}</dt>
                  <dd>{fila.costo}</dd>
                </div>
              )}
              {fila.valor === null ? null : (
                <div>
                  <dt>{textos.valor}</dt>
                  <dd>{fila.valor}</dd>
                </div>
              )}
            </dl>
            {fila.sinCosto === null ? null : (
              <span className={estilos["sin-costo"]}>
                <Insignia tono="peligro">{textos.sinCosto}</Insignia> {fila.sinCosto}
              </span>
            )}
          </li>
        ))}
      </ul>
      {vista.hrefDeSiguiente === null ? null : (
        <a href={vista.hrefDeSiguiente}>{textos.siguiente}</a>
      )}
    </div>
  );
}
