import { Insignia } from "../../../componentes/Insignia";
import { PaginaSiguiente } from "../../../patrones/PaginaSiguiente";
import { armarLaListaDeNotas, type ListaDeNotasParaLaLista } from "./modelo-de-lista-de-notas";
import type { TextosDeNotas } from "./textos-de-notas";
import estilos from "../Compras.module.css";

export type PropsDePantallaDeListaDeNotas = Readonly<{
  lista: ListaDeNotasParaLaLista;
  textos: TextosDeNotas;
}>;

/**
 * «Notas de crédito» (lista de la empresa; maqueta `compra.html`, COM-4): una nota por fila (proveedor y número; fecha, factura que corrige e importe; «Anulada» con su motivo) y «Página siguiente». SOLO LECTURA: cada fila
 * es un enlace a «Notas de la factura» de la factura que corrige, donde se carga y se anula con el permiso de cada acción. Sin estado ni hooks: es una página de servidor. El `h1` lo pone el armazón.
 */
export function PantallaDeListaDeNotas({ lista, textos }: PropsDePantallaDeListaDeNotas) {
  const armada = armarLaListaDeNotas(lista, textos);
  return (
    <div className={estilos["cuerpo"]}>
      {armada.vacio === null ? (
        <ul className={estilos["lista"]}>
          {armada.filas.map((fila) => {
            const contenido = (
              <>
                <span className={estilos["titulo"]}>{fila.titulo}</span>{" "}
                <span className={estilos["segunda"]}>{fila.segunda}</span>
                {fila.anulacion === null ? null : (
                  <>
                    {" "}
                    <span className={estilos["motivo"]}>
                      <Insignia tono="peligro">{fila.anulacion.texto}</Insignia>
                      {fila.anulacion.motivo === null ? null : (
                        <span> {fila.anulacion.motivo}</span>
                      )}
                    </span>
                  </>
                )}
              </>
            );
            const clase =
              fila.anulacion === null
                ? estilos["fila"]
                : `${estilos["fila"] ?? ""} ${estilos["filaConMotivo"] ?? ""}`;
            return (
              <li key={fila.id}>
                {fila.href === null ? (
                  <span className={clase}>{contenido}</span>
                ) : (
                  <a className={clase} href={fila.href} aria-label={fila.nombreAccesible}>
                    {contenido}
                  </a>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className={estilos["suave"]}>{armada.vacio}</p>
      )}
      <PaginaSiguiente enlace={armada.paginaSiguiente} />
    </div>
  );
}
