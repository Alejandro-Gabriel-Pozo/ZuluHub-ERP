import type { ReactNode } from "react";
import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";
import { ROL } from "../cuenta-corriente/roles-de-tabla";
import type { PestanasArmadas } from "./modelo-de-pestanas";
import type { SinPrecioArmadas } from "./modelo-sin-precio";
import { PestanasDeReservas } from "./PestanasDeReservas";
import estilos from "./Reservas.module.css";
import propios from "./SinPrecio.module.css";

/** El rótulo de la columna dentro de la celda: se ve solo en celular. El lector de pantalla ya lo tiene por el encabezado. */
function Rotulo({ texto }: Readonly<{ texto: string }>) {
  return (
    <span aria-hidden="true" className={propios["rotulo"]}>
      {texto}
    </span>
  );
}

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
        <table {...ROL.tabla} className={propios["tabla"]} aria-label={sinPrecio.titulo}>
          <thead {...ROL.grupo}>
            <tr {...ROL.fila}>
              <th {...ROL.columna} scope="col">
                {sinPrecio.columnas.habitacion}
              </th>
              <th {...ROL.columna} scope="col">
                {sinPrecio.columnas.titular}
              </th>
              <th {...ROL.columna} scope="col">
                {sinPrecio.columnas.entrada}
              </th>
              <th {...ROL.columna} scope="col">
                {sinPrecio.columnas.salida}
              </th>
              <td {...ROL.celda} />
            </tr>
          </thead>
          <tbody {...ROL.grupo}>
            {sinPrecio.filas.map((f) => (
              <tr {...ROL.fila} key={f.clave}>
                <td {...ROL.celda} className={propios["entera"]}>
                  <Rotulo texto={sinPrecio.columnas.habitacion} />
                  {f.habitacion}
                </td>
                <td {...ROL.celda} className={propios["entera"]}>
                  <Rotulo texto={sinPrecio.columnas.titular} />
                  {f.titular}
                </td>
                <td {...ROL.celda} className={propios["sinPartir"]}>
                  <Rotulo texto={sinPrecio.columnas.entrada} />
                  {f.entrada}
                </td>
                <td {...ROL.celda} className={propios["sinPartir"]}>
                  <Rotulo texto={sinPrecio.columnas.salida} />
                  {f.salida}
                </td>
                <td {...ROL.celda} className={`${propios["entera"]} ${propios["sinPartir"]}`}>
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
