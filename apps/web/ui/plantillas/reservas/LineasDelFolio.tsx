import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";
import type { LineaArmada } from "./modelo-del-folio";
import estilos from "./Reserva.module.css";

/** Por qué la cuenta sigue abierta, una línea por motivo. */
export function LineasDelFolio({ lineas }: Readonly<{ lineas: readonly LineaArmada[] }>) {
  return (
    <ul className={estilos["lista"]}>
      {lineas.map((l) => (
        <li key={l.clave} className={estilos["seccion"]}>
          <p className={estilos["saldo"]}>
            <strong>{l.rotulo}</strong>
            {l.importe === null ? null : (
              <strong className={estilos["importe"]}>{l.importe}</strong>
            )}
          </p>
          {l.verFactura === null ? null : (
            <EnlaceDeAccion variante="secundaria" href={l.verFactura.href}>
              {l.verFactura.texto}
            </EnlaceDeAccion>
          )}
        </li>
      ))}
    </ul>
  );
}
