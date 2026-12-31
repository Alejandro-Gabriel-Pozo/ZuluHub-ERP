import type { TablaArmada } from "./modelo-de-anulaciones";
import estilos from "./Anulaciones.module.css";

/** Una tabla que se desliza sola (no la página): la zona recibe el foco para moverla con el teclado y lleva el nombre de su bloque. */
export function TablaDeInforme({
  nombre,
  datos,
  columnaDePersona,
}: {
  nombre: string;
  datos: TablaArmada;
  columnaDePersona: string;
}) {
  const claseDe = (i: number): string | undefined =>
    datos.numericas[i] === true
      ? estilos["numerica"]
      : datos.encabezados[i] === columnaDePersona
        ? estilos["persona"]
        : undefined;
  return (
    <div className={estilos["contenedor"]} role="region" aria-label={nombre} tabIndex={0}>
      <table className={estilos["tabla"]}>
        <thead>
          <tr>
            {datos.encabezados.map((e, i) => (
              <th key={e} scope="col" className={claseDe(i)}>
                {e}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {datos.filas.map((fila, f) => (
            <tr key={f}>
              {fila.map((celda, i) => (
                <td key={i} className={claseDe(i)}>
                  {celda}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
