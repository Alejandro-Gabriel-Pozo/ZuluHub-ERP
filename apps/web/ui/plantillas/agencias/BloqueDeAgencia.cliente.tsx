"use client";

import { useState } from "react";
import { Boton } from "../../componentes/Boton.cliente";
import { Insignia } from "../../componentes/Insignia";
import { Selector } from "../../componentes/Selector";
import { BotonDeEnvio } from "../../patrones/BotonDeEnvio.cliente";
import {
  FormularioDeAccion,
  type AccionDeFormulario,
} from "../../patrones/FormularioDeAccion.cliente";
import estilos from "./Agencias.module.css";
import { pesos, porcentajeVisible } from "./modelo-de-agencias";
import type { TextosDeAgencias } from "./textos-de-agencias";

export type HabitacionDelBloque = Readonly<{
  estadiaId: string;
  habitacion: string;
  /** Una cancelada o que no se presentó no lleva agencia. */
  vigente: boolean;
  agencia: string | null;
  liquidada: boolean;
  /** Solo para quien puede ver agencias. */
  comision: Readonly<{ porcentaje: string; estimada: string }> | null;
  /** `null` si no hay agencia que quitar o ya está liquidada. */
  accionDeQuitar: AccionDeFormulario | null;
}>;

const TODA = "toda";

/** El bloque «Agencia» de la reserva: qué agencia tiene cada habitación y el formulario para ponerla en una o en todas. */
export function BloqueDeAgencia({
  habitaciones,
  agencias,
  accionDePoner,
  textos,
}: Readonly<{
  habitaciones: readonly HabitacionDelBloque[];
  agencias: readonly Readonly<{ id: string; nombre: string }>[];
  /** Lee `agenciaId` y `donde` (el id de una habitación o «toda»). */
  accionDePoner: AccionDeFormulario;
  textos: TextosDeAgencias;
}>) {
  const vigentes = habitaciones.filter((h) => h.vigente);
  const [agencia, setAgencia] = useState("");
  const [donde, setDonde] = useState(vigentes.length > 1 ? TODA : (vigentes[0]?.estadiaId ?? ""));
  return (
    <section className={estilos["raiz"]} aria-label={textos.bloqueTitulo}>
      <h2>{textos.bloqueTitulo}</h2>
      <ul className={estilos["lista"]}>
        {habitaciones.map((h) => (
          <li key={h.estadiaId} className={estilos["fila"]}>
            <div className={estilos["datos"]}>
              <span className={estilos["nombre"]}>{h.habitacion}</span>
              <span>{h.agencia ?? textos.bloqueSinAgencia}</span>
              {h.comision === null ? null : (
                <span>
                  {textos.bloqueEstimada}: {pesos(h.comision.estimada)} (
                  {porcentajeVisible(h.comision.porcentaje)})
                </span>
              )}
              {h.liquidada ? <Insignia tono="neutro">{textos.bloqueLiquidada}</Insignia> : null}
            </div>
            {h.accionDeQuitar === null ? null : (
              <FormularioDeAccion accion={h.accionDeQuitar}>
                <BotonDeEnvio variante="secundaria">{textos.bloqueQuitar}</BotonDeEnvio>
              </FormularioDeAccion>
            )}
          </li>
        ))}
      </ul>
      {habitaciones.some((h) => h.comision !== null) ? <p>{textos.base}</p> : null}
      {vigentes.length === 0 || agencias.length === 0 ? null : (
        <FormularioDeAccion accion={accionDePoner}>
          <Selector
            dato="agencia-de-la-reserva"
            etiqueta={textos.agencia}
            nombre="agenciaId"
            valor={agencia}
            alCambiar={setAgencia}
            textoDeElegir={textos.elegir}
            opciones={agencias.map((a) => ({ valor: a.id, etiqueta: a.nombre }))}
          />
          {vigentes.length > 1 ? (
            <Selector
              dato="habitacion-de-la-agencia"
              etiqueta={textos.bloqueHabitacion}
              nombre="donde"
              valor={donde}
              alCambiar={setDonde}
              opciones={[
                { valor: TODA, etiqueta: textos.bloqueToda },
                ...vigentes.map((h) => ({ valor: h.estadiaId, etiqueta: h.habitacion })),
              ]}
            />
          ) : (
            <input type="hidden" name="donde" value={donde} />
          )}
          {agencia === "" ? (
            <Boton deshabilitado>{textos.bloquePoner}</Boton>
          ) : (
            <BotonDeEnvio>{textos.bloquePoner}</BotonDeEnvio>
          )}
        </FormularioDeAccion>
      )}
    </section>
  );
}
