import { EnlaceDeAccion } from "../../../componentes/EnlaceDeAccion";
import { PaginaSiguiente } from "../../../patrones/PaginaSiguiente";
import { RUTA_DE_NUEVA_ORDEN } from "../rutas-de-compras";
import { armarLaListaDeOrdenes, type ListaDeOrdenesParaLaPantalla } from "./modelo-de-ordenes";
import type { TextosDeOrdenes } from "./textos-de-ordenes";
import estilos from "../Compras.module.css";

export type PropsDePantallaDeListaDeOrdenes = Readonly<{
  lista: ListaDeOrdenesParaLaPantalla;
  textos: TextosDeOrdenes;
  /** La persona puede crear órdenes (`ordenes_de_compra.crear`): sin permiso no hay enlace. Solo ayuda: la pantalla de destino y su acción vuelven a pedir el permiso. */
  puedeCrear?: boolean;
}>;

/**
 * «Órdenes de compra» (N4; maqueta `orden.html`, estado `lista`): una orden por fila (número o «Borrador», proveedor, estado, cuánto llegó y entrega) y «Página siguiente». Sin filtros en la primera versión.
 * SOLO LECTURA salvo el enlace «Nueva orden». Cada fila es un enlace al detalle con su nombre accesible completo. Sin estado ni hooks: es una página de servidor. El `h1` lo pone el armazón.
 */
export function PantallaDeListaDeOrdenes({
  lista,
  textos,
  puedeCrear = false,
}: PropsDePantallaDeListaDeOrdenes) {
  const armada = armarLaListaDeOrdenes(lista, textos);
  return (
    <div className={estilos["cuerpo"]}>
      {puedeCrear ? (
        <EnlaceDeAccion href={RUTA_DE_NUEVA_ORDEN}>{textos.nuevaOrden}</EnlaceDeAccion>
      ) : null}
      {armada.vacio === null ? (
        <ul className={estilos["lista"]}>
          {armada.filas.map((fila) => (
            <li key={fila.id}>
              <a className={estilos["fila"]} href={fila.href} aria-label={fila.nombreAccesible}>
                <span className={estilos["titulo"]}>{fila.titulo}</span>{" "}
                <span className={estilos["segunda"]}>{fila.segunda}</span>
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <p className={estilos["suave"]}>{armada.vacio}</p>
      )}
      <PaginaSiguiente enlace={armada.paginaSiguiente} />
    </div>
  );
}
