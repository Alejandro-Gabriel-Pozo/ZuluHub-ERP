import { EnlaceDeAccion } from "../../../componentes/EnlaceDeAccion";
import { PaginaSiguiente } from "../../../patrones/PaginaSiguiente";
import { RUTA_DE_DEVOLVER } from "../rutas-de-compras";
import {
  armarLaListaDeDevoluciones,
  type ListaDeDevolucionesParaLaPantalla,
} from "./modelo-de-devoluciones";
import type { TextosDeDevoluciones } from "./textos-de-devoluciones";
import estilos from "../Compras.module.css";

export type PropsDePantallaDeListaDeDevoluciones = Readonly<{
  lista: ListaDeDevolucionesParaLaPantalla;
  textos: TextosDeDevoluciones;
  /** La persona puede devolver (`devoluciones_a_proveedor.registrar`): sin permiso no hay enlace. Solo ayuda: la pantalla de destino y su acción vuelven a pedir el permiso. */
  puedeDevolver?: boolean;
}>;

/**
 * «Devoluciones al proveedor» (Compras N4): una devolución por fila (número, proveedor, motivo y fecha; las anuladas lo dicen) y «Página siguiente». SOLO LECTURA salvo el enlace «Devolver al proveedor».
 * Cada fila es un enlace al detalle con su nombre accesible completo. Sin estado ni hooks: es una página de servidor. El `h1` lo pone el armazón.
 */
export function PantallaDeListaDeDevoluciones({
  lista,
  textos,
  puedeDevolver = false,
}: PropsDePantallaDeListaDeDevoluciones) {
  const armada = armarLaListaDeDevoluciones(lista, textos);
  return (
    <div className={estilos["cuerpo"]}>
      {puedeDevolver ? (
        <EnlaceDeAccion href={RUTA_DE_DEVOLVER}>{textos.devolverAlProveedor}</EnlaceDeAccion>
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
