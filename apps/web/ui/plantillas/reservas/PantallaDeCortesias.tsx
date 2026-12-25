import type { ReactNode } from "react";
import { FormularioDeFiltrosDeCortesias } from "./FormularioDeFiltrosDeCortesias.cliente";
import type { CortesiasArmadas } from "./modelo-de-cortesias";
import type { PestanasArmadas } from "./modelo-de-pestanas";
import { PestanasDeReservas } from "./PestanasDeReservas";
import estilos from "./Reservas.module.css";

/** «Cortesías»: el período y la tabla de noches sin cargo por jornada y persona. Solo se mira. */
export function PantallaDeCortesias({
  cortesias,
  pestanas = null,
  error,
}: Readonly<{
  /** `null` si no se pudo leer (entonces va `error`). */
  cortesias: CortesiasArmadas | null;
  pestanas?: PestanasArmadas | null;
  error?: ReactNode;
}>) {
  return (
    <div className={estilos["raiz"]}>
      <PestanasDeReservas pestanas={pestanas} />
      {error ?? null}
      {cortesias === null ? null : (
        <>
          <FormularioDeFiltrosDeCortesias
            key={`${cortesias.filtros.periodo.desde}-${cortesias.filtros.periodo.hasta}`}
            {...cortesias.filtros}
          />
          {cortesias.filtros.error !== undefined ? null : cortesias.vacio !== null ? (
            <p className={estilos["detalle"]}>{cortesias.vacio}</p>
          ) : (
            <table className={estilos["tabla"]} aria-label={cortesias.titulo}>
              <thead>
                <tr>
                  <th scope="col">{cortesias.columnas.fecha}</th>
                  <th scope="col">{cortesias.columnas.persona}</th>
                  <th scope="col">{cortesias.columnas.cortesias}</th>
                </tr>
              </thead>
              <tbody>
                {cortesias.filas.map((f) => (
                  <tr key={f.clave}>
                    <td>{f.fecha}</td>
                    <td>{f.persona}</td>
                    <td>{f.noches}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </div>
  );
}
