import { EnlaceDeAccion } from "../../../componentes/EnlaceDeAccion";
import { PaginaSiguiente } from "../../../patrones/PaginaSiguiente";
import { RUTA_DE_NUEVO_GASTO } from "../rutas-de-compras";
import { armarLaListaDeGastos, type ListaDeGastosParaLaPantalla } from "./modelo-de-gastos";
import type { TextosDeGastos } from "./textos-de-gastos";
import estilos from "../Compras.module.css";

export type PropsDePantallaDeListaDeGastos = Readonly<{
  lista: ListaDeGastosParaLaPantalla;
  textos: TextosDeGastos;
  /** La persona puede registrar un gasto (`gastos.registrar`): sin permiso no hay enlace. Solo ayuda: la pantalla de destino y su acción vuelven a pedir el permiso. */
  puedeRegistrar?: boolean;
}>;

/**
 * «Gastos» (Compras GS-2): un gasto por fila (factura y proveedor; estado, rubro, período, fecha y total) y «Página siguiente». SOLO LECTURA salvo el enlace «Nuevo gasto». Cada fila es un enlace a la ficha con su
 * nombre accesible completo. Sin `costos.ver` la fila no trae el total. Sin estado ni hooks: es una página de servidor. El `h1` lo pone el armazón.
 */
export function PantallaDeListaDeGastos({
  lista,
  textos,
  puedeRegistrar = false,
}: PropsDePantallaDeListaDeGastos) {
  const armada = armarLaListaDeGastos(lista, textos);
  return (
    <div className={estilos["cuerpo"]}>
      {puedeRegistrar ? (
        <EnlaceDeAccion href={RUTA_DE_NUEVO_GASTO}>{textos.nuevo}</EnlaceDeAccion>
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
