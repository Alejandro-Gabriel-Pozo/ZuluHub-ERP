import { armarElHistorial, type RastroParaLaPantalla } from "./modelo-del-historial";
import type { TextosDelHistorial } from "./textos-del-historial";
import estilos from "../Compras.module.css";

export type PropsDelHistorialDeLaFactura = Readonly<{
  rastro: RastroParaLaPantalla;
  textos: TextosDelHistorial;
}>;

/**
 * El historial de la factura, arriba del detalle (tramo 3b): solo lectura, sin título ni botones. Sin hechos no se dibuja nada. Qué hechos y qué personas salen lo decide el servidor (`rastroDeLaFactura`); acá solo se muestran.
 */
export function HistorialDeLaFactura({ rastro, textos }: PropsDelHistorialDeLaFactura) {
  const filas = armarElHistorial(rastro, textos);
  if (filas.length === 0) return null;
  return (
    <ul className={estilos["lista"]}>
      {filas.map((f) => (
        <li key={f.clave} className={estilos["linea"]}>
          <span className={estilos["detalle"]}>{f.hecho}</span>
          <span className={estilos["suave"]}>{f.detalle}</span>
        </li>
      ))}
    </ul>
  );
}
