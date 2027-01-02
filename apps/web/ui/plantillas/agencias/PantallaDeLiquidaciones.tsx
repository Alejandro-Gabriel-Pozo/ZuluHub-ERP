import type { ErrorPublico } from "../../../../../src/capacidades/experiencia/respuesta";
import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";
import { ErrorDelDetalle } from "../../patrones/ErrorDelDetalle";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { PorQueNoPuedo } from "../../patrones/PorQueNoPuedo";
import estilos from "./Agencias.module.css";
import { Historial, type LiquidacionDelHistorial } from "./Historial.cliente";
import { Liquidar } from "./Liquidar.cliente";
import type { HabitacionPendiente } from "./modelo-de-agencias";
import { pesos } from "./modelo-de-agencias";
import { RUTA_DE_LIQUIDACIONES_DE_AGENCIAS } from "./rutas-de-agencias";
import type { TextosDeAgencias } from "./textos-de-agencias";

/** «Liquidaciones de agencias»: se elige la agencia, se liquida lo que salió y debajo queda el historial. */
export function PantallaDeLiquidaciones({
  agencias,
  elegida,
  anotada,
  motivoSinLiquidar,
  pendientes,
  error,
  accionDeLiquidar,
  liquidaciones,
  textos,
}: Readonly<{
  agencias: readonly Readonly<{ id: string; nombre: string | null; sinLiquidar: number }>[];
  elegida: string | null;
  /** La que se acaba de registrar: se dice qué quedó anotado. */
  anotada: LiquidacionDelHistorial | null;
  /** Por qué no puede liquidar (qué permiso falta); `null` si puede. */
  motivoSinLiquidar: string | null;
  pendientes: readonly HabitacionPendiente[] | null;
  error: ErrorPublico | null;
  accionDeLiquidar: AccionDeFormulario | null;
  liquidaciones: readonly LiquidacionDelHistorial[];
  textos: TextosDeAgencias;
}>) {
  return (
    <div className={estilos["raiz"]}>
      {agencias.length === 0 ? <p>{textos.vacio}</p> : null}
      <ul className={estilos["lista"]} aria-label={textos.agencia}>
        {agencias.map((a) => (
          <li key={a.id} className={estilos["fila"]}>
            <EnlaceDeAccion
              href={`${RUTA_DE_LIQUIDACIONES_DE_AGENCIAS}?agencia=${a.id}`}
              variante="secundaria"
              actual={a.id === elegida}
            >
              {a.nombre ?? textos.sinNombre}
            </EnlaceDeAccion>
            {a.sinLiquidar > 0 ? (
              <span>
                {textos.sinLiquidar}: {a.sinLiquidar}
              </span>
            ) : null}
          </li>
        ))}
      </ul>
      {anotada === null ? null : (
        <p role="status">
          {textos.anotada} {anotada.agencia ?? textos.sinNombre} · {textos.habitaciones}:{" "}
          {anotada.habitaciones} · {textos.acordada}: {pesos(anotada.importe)}
        </p>
      )}
      {motivoSinLiquidar === null ? null : <PorQueNoPuedo texto={motivoSinLiquidar} />}
      {error === null ? null : <ErrorDelDetalle error={error} />}
      {pendientes === null || accionDeLiquidar === null ? null : (
        // La clave es la agencia y la última anotada: cambiar de agencia o liquidar arranca de cero; un «cambió» conserva lo escrito.
        <Liquidar
          key={`${elegida ?? ""}:${anotada?.id ?? ""}`}
          habitaciones={pendientes}
          accion={accionDeLiquidar}
          textos={textos}
        />
      )}
      <Historial liquidaciones={liquidaciones} textos={textos} />
    </div>
  );
}
