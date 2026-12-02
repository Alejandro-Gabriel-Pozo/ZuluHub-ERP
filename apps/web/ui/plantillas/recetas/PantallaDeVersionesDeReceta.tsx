import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";
import { Texto } from "../../primitivas/Texto";
import type { VersionesArmadas } from "./modelo-de-versiones";
import estilos from "./PantallaDeUnaReceta.module.css";

export type PropsDePantallaDeVersionesDeReceta = Readonly<{ versiones: VersionesArmadas }>;

/**
 * Las versiones de una receta (maqueta `receta.html`, 09/11/2026, `vVersiones`), solo lectura: el nombre del producto y, de la más nueva a la más vieja, «Versión N · vigente», su costo (si la
 * consulta lo trajo), cuándo y quién la guardó, y «Comparar» con la anterior desde la segunda. Sin textos propios: todos llegan resueltos. El `h1` («Versiones») lo pone el armazón.
 */
export function PantallaDeVersionesDeReceta({ versiones }: PropsDePantallaDeVersionesDeReceta) {
  return (
    <div className={estilos["raiz"]}>
      <Texto como="h2" variante="subtitulo">
        {versiones.titulo}
      </Texto>
      <ul className={estilos["lista"]}>
        {versiones.filas.map((fila) => (
          <li key={fila.clave} className={estilos["linea"]}>
            <span className={estilos["renglon"]}>
              <span className={estilos["nombre"]}>{fila.rotulo}</span>
              {fila.costo === null ? null : (
                <span className={`${estilos["valor"] ?? ""} ${estilos["fuerte"] ?? ""}`}>
                  {fila.costo}
                </span>
              )}
            </span>
            <span className={estilos["detalle"]}>{fila.detalle}</span>
            {fila.comparar === null ? null : (
              <div className={estilos["acciones"]}>
                <EnlaceDeAccion href={fila.comparar.href} variante="secundaria">
                  {fila.comparar.texto}
                </EnlaceDeAccion>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
