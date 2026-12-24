import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";
import { Insignia } from "../../componentes/Insignia";
import { Texto } from "../../primitivas/Texto";
import { FiltroDeEstado } from "./FiltroDeEstado.cliente";
import {
  fechaVisible,
  nombreDelEstado,
  t,
  tonoDelEstado,
  type EstadoEnPantalla,
} from "./modelo-de-presupuestos";
import estilos from "./Presupuestos.module.css";
import { formatearImporte } from "../../patrones/formato-fiscal";
import {
  rutaDelPresupuesto,
  RUTA_DE_LA_PLANTILLA,
  RUTA_DE_PRESUPUESTO_NUEVO,
} from "./rutas-de-presupuestos";

export type FilaDePresupuesto = Readonly<{
  id: string;
  numero: number;
  cliente: string;
  validezHasta: string;
  estado: EstadoEnPantalla;
  vencido: boolean;
  total: string;
}>;

/** La lista de presupuestos (P3): del número más alto al más bajo, de a una página. Lo que se puede hacer lo decide el servidor al hacerlo. */
export function PantallaDeLista({
  filas,
  estado,
  siguiente,
}: Readonly<{ filas: readonly FilaDePresupuesto[]; estado: string; siguiente: string | null }>) {
  return (
    <div className={estilos["raiz"]}>
      <EnlaceDeAccion href={RUTA_DE_PRESUPUESTO_NUEVO}>
        {t("presupuestos.lista.nuevo")}
      </EnlaceDeAccion>
      <EnlaceDeAccion href={RUTA_DE_LA_PLANTILLA} variante="secundaria">
        {t("presupuestos.plantilla.titulo")}
      </EnlaceDeAccion>
      <FiltroDeEstado estado={estado} />
      {filas.length === 0 ? <Texto>{t("presupuestos.lista.sin_resultados")}</Texto> : null}
      <ul className={estilos["lista"]}>
        {filas.map((f) => (
          <li key={f.id} className={`${estilos["seccion"] ?? ""} ${estilos["tarjeta"] ?? ""}`}>
            <div className={estilos["fila"]}>
              <a className={estilos["abrir"]} href={rutaDelPresupuesto(f.id)}>
                {t("presupuestos.campo.numero")} {f.numero} · {f.cliente}
              </a>
              <Insignia tono={tonoDelEstado(f.estado, f.vencido)}>
                {nombreDelEstado(f.estado, f.vencido)}
              </Insignia>
            </div>
            <div className={estilos["fila"]}>
              <Texto como="span">
                {t("presupuestos.campo.vale_hasta")} {fechaVisible(f.validezHasta)}
              </Texto>
              <Texto como="span">
                {t("presupuestos.campo.total")} {formatearImporte(f.total)}
              </Texto>
            </div>
          </li>
        ))}
      </ul>
      {siguiente === null ? null : (
        <EnlaceDeAccion href={siguiente} variante="secundaria">
          {t("presupuestos.lista.siguientes")}
        </EnlaceDeAccion>
      )}
    </div>
  );
}
