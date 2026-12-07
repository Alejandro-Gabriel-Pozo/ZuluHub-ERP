import { Texto } from "../../primitivas/Texto";
import type { ComparacionArmada } from "./modelo-de-versiones";
import estilos from "./PantallaDeUnaReceta.module.css";

export type PropsDePantallaDeCompararVersiones = Readonly<{ comparacion: ComparacionArmada }>;

/**
 * Comparar dos versiones de la receta (maqueta `receta.html`, 09/11/2026, `vComparar`; decisión 99), solo lectura: el nombre del producto, «Versión A → B», cada ingrediente que se agregó, se
 * quitó o cambió (o «No hay cambios.») y, si la consulta lo trajo, el costo antes, ahora y la diferencia. Sin textos propios: todos llegan resueltos. El `h1` («Comparar») lo pone el armazón.
 */
export function PantallaDeCompararVersiones({ comparacion }: PropsDePantallaDeCompararVersiones) {
  return (
    <div className={estilos["raiz"]}>
      <Texto como="h2" variante="subtitulo">
        {comparacion.titulo}
      </Texto>
      <Texto>{comparacion.encabezado}</Texto>
      {comparacion.sinCambios === null ? (
        <ul className={estilos["lista"]}>
          {comparacion.cambios.map((cambio) => (
            <li key={cambio.clave} className={estilos["linea"]}>
              <span className={estilos["renglon"]}>
                <span className={estilos["nombre"]}>{cambio.nombre}</span>
                <span className={estilos["rotulo"]}>{cambio.marca}</span>
              </span>
              <span className={estilos["detalle"]}>{cambio.detalle}</span>
            </li>
          ))}
        </ul>
      ) : (
        <Texto variante="suave">{comparacion.sinCambios}</Texto>
      )}
      {comparacion.costos.length === 0 ? null : (
        <div className={estilos["resumen"]}>
          {comparacion.costos.map((dato) => (
            <div key={dato.rotulo} className={estilos["renglon"]}>
              <span className={dato.fuerte ? estilos["fuerte"] : estilos["rotulo"]}>
                {dato.rotulo}
              </span>
              <span
                className={`${estilos["valor"] ?? ""} ${dato.fuerte ? (estilos["fuerte"] ?? "") : ""}`}
              >
                {dato.valor}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
