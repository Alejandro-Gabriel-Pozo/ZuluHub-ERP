"use client";

import { useState } from "react";
import { TOPE_DE_CARACTERES_DEL_MOTIVO_DE_PRECIO } from "../../../../../src/primitivas/texto/motivo-de-precio";
import { Boton } from "../../componentes/Boton.cliente";
import { Campo } from "../../componentes/Campo";
import { Insignia } from "../../componentes/Insignia";
import { BotonDeEnvio } from "../../patrones/BotonDeEnvio.cliente";
import {
  FormularioDeAccion,
  type AccionDeFormulario,
} from "../../patrones/FormularioDeAccion.cliente";
import estilos from "./Agencias.module.css";
import { pesos } from "./modelo-de-agencias";
import type { TextosDeAgencias } from "./textos-de-agencias";

export type LiquidacionDelHistorial = Readonly<{
  id: string;
  agencia: string | null;
  habitaciones: number;
  importeCalculado: string;
  importe: string;
  motivoDeAjuste: string | null;
  /** Fecha y hora de Argentina, ya escritas. */
  liquidadaEl: string;
  /** El correo; `null` si no se puede mostrar. */
  liquidadaPor: string | null;
  anuladaEl: string | null;
  anuladaPor: string | null;
  motivoDeAnulacion: string | null;
  calculadoHoy: string | null;
  /** `null` si está anulada o la persona no puede anular. */
  accionDeAnular: AccionDeFormulario | null;
}>;

function Anular({
  accion,
  textos,
}: Readonly<{ accion: AccionDeFormulario; textos: TextosDeAgencias }>) {
  const [motivo, setMotivo] = useState("");
  return (
    <details>
      <summary>{textos.anular}</summary>
      <FormularioDeAccion accion={accion}>
        <p>{textos.anularAviso}</p>
        <Campo
          dato="motivo-de-la-anulacion-de-la-liquidacion"
          etiqueta={textos.motivo}
          nombre="motivo"
          valor={motivo}
          alCambiar={setMotivo}
          largoMaximo={TOPE_DE_CARACTERES_DEL_MOTIVO_DE_PRECIO}
          autoComplete="off"
        />
        {motivo.trim() === "" ? (
          <Boton deshabilitado>{textos.anular}</Boton>
        ) : (
          <BotonDeEnvio variante="secundaria">{textos.anular}</BotonDeEnvio>
        )}
      </FormularioDeAccion>
    </details>
  );
}

/** Las liquidaciones, de la más nueva a la más vieja: nada se borra; una anulada queda con su motivo. */
export function Historial({
  liquidaciones,
  textos,
}: Readonly<{ liquidaciones: readonly LiquidacionDelHistorial[]; textos: TextosDeAgencias }>) {
  if (liquidaciones.length === 0) return null;
  return (
    <section className={estilos["raiz"]} aria-label={textos.historial}>
      <h2>{textos.historial}</h2>
      <ul className={estilos["lista"]}>
        {liquidaciones.map((l) => (
          <li key={l.id} className={estilos["fila"]}>
            <div className={estilos["datos"]}>
              <span className={estilos["nombre"]}>{l.agencia ?? textos.sinNombre}</span>
              <span>
                {l.liquidadaEl} · {textos.habitaciones}: {l.habitaciones}
              </span>
              {l.liquidadaPor === null ? null : (
                <span>
                  {textos.liquido}: {l.liquidadaPor}
                </span>
              )}
              <span>
                {textos.calculada}: {pesos(l.importeCalculado)}
              </span>
              <span>
                {textos.acordada}: {pesos(l.importe)}
              </span>
              {l.motivoDeAjuste === null ? null : <span>{l.motivoDeAjuste}</span>}
              {l.anuladaEl === null ? (
                <Insignia tono="neutro">{textos.bloqueLiquidada}</Insignia>
              ) : (
                <span>
                  <Insignia tono="neutro">{textos.anulada}</Insignia> {l.anuladaEl}:{" "}
                  {l.motivoDeAnulacion}
                  {l.anuladaPor === null ? null : ` · ${textos.anulo}: ${l.anuladaPor}`}
                </span>
              )}
              {l.calculadoHoy === null ? null : (
                <span>
                  {textos.cambioDespues} {pesos(l.calculadoHoy)}
                </span>
              )}
            </div>
            {l.accionDeAnular === null ? null : (
              <Anular accion={l.accionDeAnular} textos={textos} />
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
