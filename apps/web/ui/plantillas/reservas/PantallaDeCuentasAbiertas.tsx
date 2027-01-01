import type { ReactNode } from "react";
import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";
import { ROL } from "../cuenta-corriente/roles-de-tabla";
import propios from "./CuentasAbiertas.module.css";
import type { CuentasAbiertasArmadas } from "./modelo-de-cuentas-abiertas";
import type { PestanasArmadas } from "./modelo-de-pestanas";
import { PestanasDeReservas } from "./PestanasDeReservas";
import estilos from "./Reservas.module.css";

/** El rótulo de la columna dentro de la celda: se ve solo cuando no hay encabezado a la vista. El lector de pantalla ya lo tiene por el encabezado. */
function Rotulo({ texto }: Readonly<{ texto: string }>) {
  return (
    <span aria-hidden="true" className={propios["rotulo"]}>
      {texto}
    </span>
  );
}

/** «Cuentas abiertas»: las que salieron y todavía tienen algo pendiente, cada una con el paso a su cuenta. */
export function PantallaDeCuentasAbiertas({
  cuentas,
  pestanas = null,
  error,
}: Readonly<{
  /** `null` si no se pudo leer (entonces va `error`). */
  cuentas: CuentasAbiertasArmadas | null;
  pestanas?: PestanasArmadas | null;
  error?: ReactNode;
}>) {
  return (
    <div className={estilos["raiz"]}>
      <PestanasDeReservas pestanas={pestanas} />
      {error ?? null}
      {cuentas === null ? null : cuentas.vacio !== null ? (
        <p className={estilos["detalle"]}>{cuentas.vacio}</p>
      ) : (
        <>
          {cuentas.filas.length === 0 ? null : (
            <table {...ROL.tabla} className={propios["tabla"]} aria-label={cuentas.titulo}>
              <thead {...ROL.grupo}>
                <tr {...ROL.fila}>
                  {Object.values(cuentas.columnas).map((columna) => (
                    <th key={columna} {...ROL.columna} scope="col">
                      {columna}
                    </th>
                  ))}
                  <td {...ROL.celda} />
                </tr>
              </thead>
              <tbody {...ROL.grupo}>
                {cuentas.filas.map((f) => (
                  <tr {...ROL.fila} key={f.clave}>
                    <td {...ROL.celda} className={propios["entera"]}>
                      <Rotulo texto={cuentas.columnas.habitacion} />
                      {f.habitacion}
                    </td>
                    <td {...ROL.celda} className={propios["entera"]}>
                      <Rotulo texto={cuentas.columnas.titular} />
                      {f.titular}
                    </td>
                    <td {...ROL.celda} className={propios["sinPartir"]}>
                      <Rotulo texto={cuentas.columnas.entrada} />
                      {f.entrada}
                    </td>
                    <td {...ROL.celda} className={propios["sinPartir"]}>
                      <Rotulo texto={cuentas.columnas.salida} />
                      {f.salida}
                    </td>
                    <td {...ROL.celda} className={propios["entera"]}>
                      <Rotulo texto={cuentas.columnas.motivo} />
                      <ul className={propios["motivos"]}>
                        {f.motivos.map((m) => (
                          <li key={m.clave}>
                            {m.rotulo}
                            {m.importe === null ? null : (
                              <>
                                {" "}
                                <strong className={propios["importe"]}>{m.importe}</strong>
                              </>
                            )}
                            {m.verFactura === null ? null : (
                              <div>
                                <EnlaceDeAccion variante="secundaria" href={m.verFactura.href}>
                                  {m.verFactura.texto}
                                </EnlaceDeAccion>
                              </div>
                            )}
                          </li>
                        ))}
                      </ul>
                    </td>
                    <td {...ROL.celda} className={propios["entera"]}>
                      <EnlaceDeAccion variante="secundaria" href={f.href}>
                        {cuentas.verCuenta}
                        {/* El lector de pantalla necesita saber de cuál: la habitación, sin texto nuevo. */}
                        <span className={propios["soloLector"]}> {f.habitacion}</span>
                      </EnlaceDeAccion>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {cuentas.quedanPorRevisar === null ? null : (
            <p className={estilos["detalle"]}>{cuentas.quedanPorRevisar}</p>
          )}
          {cuentas.siguiente === null ? null : (
            <div>
              <EnlaceDeAccion variante="secundaria" href={cuentas.siguiente.href}>
                {cuentas.siguiente.texto}
              </EnlaceDeAccion>
            </div>
          )}
        </>
      )}
    </div>
  );
}
