import type { SalidasVistas } from "./modelo-del-cierre";
import estilos from "./PantallaDelCierre.module.css";

/** Las salidas de plata de la jornada cerrada: el total arriba y una tarjeta por salida (la anulada se marca y no suma). Solo lectura. */
export function SalidasDelDia({ salidas }: Readonly<{ salidas: SalidasVistas }>) {
  return (
    <>
      <div className={estilos["renglon"]}>
        <span>{salidas.rotuloDelTotal}</span>
        <strong className={estilos["monto"]}>{salidas.total}</strong>
      </div>
      <ul className={estilos["lista"]}>
        {salidas.salidas.map((salida) => (
          <li key={salida.id} className={estilos["item"]}>
            <div className={estilos["tarjeta"]}>
              <div className={estilos["renglon"]}>
                <span>{salida.encabezado}</span>
                <strong className={estilos["monto"]}>{salida.importe}</strong>
              </div>
              <span className={estilos["suave"]}>{salida.detalle}</span>
              {salida.anulada === null ? null : (
                <span className={estilos["suave"]}>{salida.anulada}</span>
              )}
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
