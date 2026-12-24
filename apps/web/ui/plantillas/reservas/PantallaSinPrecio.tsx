import type { ReactNode } from "react";
import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";
import type { PestanasArmadas } from "./modelo-de-pestanas";
import type { SinPrecioArmadas } from "./modelo-sin-precio";
import { PestanasDeReservas } from "./PestanasDeReservas";
import estilos from "./Reservas.module.css";

/** «Sin precio»: las habitaciones a las que les falta el precio, cada una con el paso a su reserva. */
export function PantallaSinPrecio({
  sinPrecio,
  pestanas = null,
  error,
}: Readonly<{
  /** `null` si no se pudo leer (entonces va `error`). */
  sinPrecio: SinPrecioArmadas | null;
  pestanas?: PestanasArmadas | null;
  error?: ReactNode;
}>) {
  return (
    <div className={estilos["raiz"]}>
      <PestanasDeReservas pestanas={pestanas} />
      {error ?? null}
      {sinPrecio === null ? null : sinPrecio.vacio !== null ? (
        <p className={estilos["detalle"]}>{sinPrecio.vacio}</p>
      ) : (
        <table className={estilos["tabla"]} aria-label={sinPrecio.titulo}>
          <thead>
            <tr>
              <th scope="col">{sinPrecio.columnas.habitacion}</th>
              <th scope="col">{sinPrecio.columnas.titular}</th>
              <th scope="col">{sinPrecio.columnas.entrada}</th>
              <th scope="col">{sinPrecio.columnas.salida}</th>
              <th scope="col" />
            </tr>
          </thead>
          <tbody>
            {sinPrecio.filas.map((f) => (
              <tr key={f.clave}>
                <td>{f.habitacion}</td>
                <td>{f.titular}</td>
                <td>{f.entrada}</td>
                <td>{f.salida}</td>
                <td>
                  <EnlaceDeAccion variante="secundaria" href={f.href}>
                    {sinPrecio.verReserva}
                  </EnlaceDeAccion>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
