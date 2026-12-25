import type { ReactNode } from "react";
import { Texto } from "../../primitivas/Texto";
import { FormularioDeFiltrosDeCerradas } from "./FormularioDeFiltrosDeCerradas.cliente";
import type { CerradasArmadas } from "./modelo-de-cerradas-sin-consumo";
import estilos from "../reservas/Reservas.module.css";

/** El reporte de cuentas cerradas sin consumo (DEC-SAL-021): el período y la tabla por jornada y persona. Solo se mira. */
export function PantallaDeCerradasSinConsumo({
  cerradas,
  error,
}: Readonly<{
  /** `null` si no se pudo leer (entonces va `error`). */
  cerradas: CerradasArmadas | null;
  error?: ReactNode;
}>) {
  return (
    <div className={estilos["raiz"]}>
      {error ?? null}
      {cerradas === null ? null : (
        <>
          <FormularioDeFiltrosDeCerradas
            key={`${cerradas.filtros.periodo.desde}-${cerradas.filtros.periodo.hasta}`}
            {...cerradas.filtros}
          />
          {cerradas.filtros.error !== undefined ? null : cerradas.vacio !== null ? (
            <Texto>{cerradas.vacio}</Texto>
          ) : (
            <div
              className={estilos["marcoDeTabla"]}
              role="region"
              aria-label={cerradas.titulo}
              tabIndex={0}
            >
              <table className={estilos["tabla"]} aria-label={cerradas.titulo}>
                <thead>
                  <tr>
                    <th scope="col" className={estilos["palabrasEnteras"]}>
                      {cerradas.columnas.fecha}
                    </th>
                    <th scope="col" className={estilos["palabrasEnteras"]}>
                      {cerradas.columnas.persona}
                    </th>
                    <th scope="col" className={estilos["palabrasEnteras"]}>
                      {cerradas.columnas.cuentas}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {cerradas.filas.map((f) => (
                    <tr key={f.clave}>
                      <td className={estilos["palabrasEnteras"]}>{f.fecha}</td>
                      <td>{f.persona}</td>
                      <td>{f.cuentas}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
