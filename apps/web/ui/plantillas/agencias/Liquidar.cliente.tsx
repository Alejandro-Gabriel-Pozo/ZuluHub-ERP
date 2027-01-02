"use client";

import { useState } from "react";
import { fechaCivilDesdeTexto } from "../../../../../src/primitivas/tiempo/fecha-civil";
import { fechaParaMostrar } from "../../../../../src/primitivas/tiempo/fecha-para-mostrar";
import { TOPE_DE_CARACTERES_DEL_MOTIVO_DE_PRECIO } from "../../../../../src/primitivas/texto/motivo-de-precio";
import { Boton } from "../../componentes/Boton.cliente";
import { Campo } from "../../componentes/Campo";
import { CampoImporte } from "../../componentes/CampoImporte";
import { Casilla } from "../../componentes/Casilla";
import { BotonDeEnvio } from "../../patrones/BotonDeEnvio.cliente";
import {
  FormularioDeAccion,
  type AccionDeFormulario,
} from "../../patrones/FormularioDeAccion.cliente";
import estilos from "./Agencias.module.css";
import {
  filtradasPorSalida,
  MAXIMO_POR_LIQUIDACION,
  pesos,
  porcentajeVisible,
  seleccionDe,
  type HabitacionPendiente,
} from "./modelo-de-agencias";
import type { TextosDeAgencias } from "./textos-de-agencias";

const fecha = (texto: string): string => {
  const leida = fechaCivilDesdeTexto(texto);
  return leida.ok ? fechaParaMostrar(leida.valor) : texto;
};

/**
 * Liquidar la comisión de una agencia: se tildan las habitaciones que salieron, se ve lo calculado y se anota lo acordado (NO registra ningún pago). Lo acordado acompaña al cálculo mientras la persona no
 * lo haya escrito; si lo escribió, se conserva. El formulario no se rearma cuando llegan datos nuevos (un «cambió» conserva lo tildado, lo escrito y el motivo).
 */
export function Liquidar({
  habitaciones,
  accion,
  textos,
}: Readonly<{
  habitaciones: readonly HabitacionPendiente[];
  /** Lee `estadiaIds`, `calculadoVisto`, `importe` y `motivo`. */
  accion: AccionDeFormulario;
  textos: TextosDeAgencias;
}>) {
  const [desmarcadas, setDesmarcadas] = useState<ReadonlySet<string>>(new Set());
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const [escrita, setEscrita] = useState<string | null>(null);
  const [motivo, setMotivo] = useState("");

  const visibles = filtradasPorSalida(habitaciones, desde, hasta);
  // Las tildadas son todas menos las que se destildaron, hasta el tope por liquidación.
  const tildadas = new Set(
    habitaciones
      .filter((h) => !desmarcadas.has(h.estadiaId))
      .slice(0, MAXIMO_POR_LIQUIDACION)
      .map((h) => h.estadiaId),
  );
  const seleccion = seleccionDe(habitaciones, tildadas);
  const afuera =
    habitaciones.filter((h) => !desmarcadas.has(h.estadiaId)).length - seleccion.ids.length;
  const acordada = escrita ?? seleccion.total;
  const hayDiferencia = acordada !== seleccion.total;

  const tildar = (ids: readonly string[], marcada: boolean) => {
    const nuevas = new Set(desmarcadas);
    for (const id of ids) {
      if (marcada) nuevas.delete(id);
      else nuevas.add(id);
    }
    setDesmarcadas(nuevas);
  };

  if (habitaciones.length === 0) return <p>{textos.nada}</p>;
  return (
    <FormularioDeAccion accion={accion}>
      <p>{textos.base}</p>
      <Campo
        dato="salida-desde-para-liquidar"
        etiqueta={textos.desde}
        tipo="date"
        valor={desde}
        alCambiar={setDesde}
      />
      <Campo
        dato="salida-hasta-para-liquidar"
        etiqueta={textos.hasta}
        tipo="date"
        valor={hasta}
        alCambiar={setHasta}
      />
      <Casilla
        dato="habitacion-a-liquidar"
        etiqueta={textos.todas}
        marcada={visibles.length > 0 && visibles.every((h) => tildadas.has(h.estadiaId))}
        alCambiar={(marcada) => {
          tildar(
            visibles.map((h) => h.estadiaId),
            marcada,
          );
        }}
      />
      <ul className={estilos["lista"]}>
        {visibles.map((h) => (
          <li key={h.estadiaId} className={estilos["fila"]}>
            <div className={estilos["datos"]}>
              <Casilla
                dato="habitacion-a-liquidar"
                etiqueta={`${h.titular} · ${fecha(h.entrada)} – ${fecha(h.salida)}`}
                marcada={tildadas.has(h.estadiaId)}
                alCambiar={(marcada) => {
                  tildar([h.estadiaId], marcada);
                }}
              />
              <span>
                {textos.alojamiento}: {pesos(h.base)} · {porcentajeVisible(h.porcentaje)}
              </span>
              <span>
                {textos.comision}: {pesos(seleccion.porHabitacion.get(h.estadiaId) ?? h.comision)}
              </span>
            </div>
          </li>
        ))}
      </ul>
      {afuera > 0 ? (
        <p>
          {textos.quedanAfuera}: {afuera}
        </p>
      ) : null}
      <p className={estilos["total"]} role="status">
        {textos.calculada} ({seleccion.ids.length}): {pesos(seleccion.total)}
      </p>
      <CampoImporte
        dato="comision-acordada-con-la-agencia"
        etiqueta={textos.acordada}
        valor={acordada}
        alCambiar={setEscrita}
      />
      {hayDiferencia ? (
        <Campo
          dato="motivo-de-la-comision-acordada"
          etiqueta={textos.motivo}
          nombre="motivo"
          valor={motivo}
          alCambiar={setMotivo}
          largoMaximo={TOPE_DE_CARACTERES_DEL_MOTIVO_DE_PRECIO}
          autoComplete="off"
        />
      ) : null}
      {seleccion.ids.map((id) => (
        <input key={id} type="hidden" name="estadiaIds" value={id} />
      ))}
      <input type="hidden" name="calculadoVisto" value={seleccion.total} />
      <input type="hidden" name="importe" value={acordada} />
      <p>{textos.noEsPago}</p>
      {seleccion.ids.length === 0 || acordada === "" || (hayDiferencia && motivo.trim() === "") ? (
        <Boton deshabilitado>{textos.liquidar}</Boton>
      ) : (
        <BotonDeEnvio>{textos.liquidar}</BotonDeEnvio>
      )}
    </FormularioDeAccion>
  );
}
