"use client";

import { useState } from "react";
import { Boton } from "../../componentes/Boton.cliente";
import { Campo } from "../../componentes/Campo";
import { CampoImporte } from "../../componentes/CampoImporte";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { useCambioDeEstado } from "./useCambioDeEstado";
import { VentanaDeReservas } from "./VentanaDeReservas.cliente";
import type { NocheDeLaTarjeta, TextosDelPrecio } from "./vista-de-la-reserva";

/** Las acciones de servidor de UNA noche, ya ligadas por la página. Solo vienen las que se ofrecen. */
export type AccionesDeLaNoche = Readonly<{
  editar?: AccionDeFormulario | undefined;
  quitar?: AccionDeFormulario | undefined;
  copiar?: AccionDeFormulario | undefined;
  cortesia?: AccionDeFormulario | undefined;
}>;

type Comunes = Readonly<{
  /** «Habitación 101 · 12/12/2026». */
  titulo: string;
  accion: AccionDeFormulario;
  textos: TextosDelPrecio;
}>;

function CampoDelMotivo({
  textos,
  valor,
  alCambiar,
}: Readonly<{ textos: TextosDelPrecio; valor: string; alCambiar: (v: string) => void }>) {
  return (
    <Campo
      dato="motivo-del-precio"
      etiqueta={textos.motivo}
      nombre="motivo"
      valor={valor}
      alCambiar={alCambiar}
      autoComplete="off"
    />
  );
}

/** «Editar»: un importe por concepto de la noche y el motivo. El nombre de cada campo lleva el id del concepto que se ve. */
function VentanaDeEditarElPrecio({
  titulo,
  accion,
  textos,
  conceptos,
}: Comunes & Readonly<{ conceptos: NocheDeLaTarjeta["conceptos"] }>) {
  const [importes, setImportes] = useState<Readonly<Record<string, string>>>(() =>
    Object.fromEntries(conceptos.map((c) => [c.id, c.importe])),
  );
  const [motivo, setMotivo] = useState("");
  return (
    <VentanaDeReservas
      abrir={textos.editar}
      titulo={`${textos.editar} · ${titulo}`}
      accion={accion}
      confirmar={textos.guardar}
      cancelar={textos.volver}
      cerrar={textos.cerrar}
      completo={motivo.trim() !== "" && conceptos.every((c) => importes[c.id] !== "")}
    >
      {conceptos.map((c) => (
        <CampoImporte
          key={c.id}
          dato="importe-de-un-concepto-de-la-noche"
          etiqueta={`${textos.importe} · ${c.nombre}`}
          nombre={`importe-${c.id}`}
          valor={importes[c.id] ?? ""}
          alCambiar={(v) => setImportes((antes) => ({ ...antes, [c.id]: v }))}
        />
      ))}
      <CampoDelMotivo textos={textos} valor={motivo} alCambiar={setMotivo} />
    </VentanaDeReservas>
  );
}

function VentanaDeQuitarElPrecio({ titulo, accion, textos }: Comunes) {
  const [motivo, setMotivo] = useState("");
  return (
    <VentanaDeReservas
      abrir={textos.quitar}
      titulo={`${textos.quitar} · ${titulo}`}
      accion={accion}
      confirmar={textos.quitar}
      varianteDeConfirmar="peligro"
      cancelar={textos.volver}
      cerrar={textos.cerrar}
      completo={motivo.trim() !== ""}
    >
      <CampoDelMotivo textos={textos} valor={motivo} alCambiar={setMotivo} />
    </VentanaDeReservas>
  );
}

function VentanaDeCortesia({ titulo, accion, textos }: Comunes) {
  const [motivo, setMotivo] = useState("");
  return (
    <VentanaDeReservas
      abrir={textos.cortesia}
      titulo={`${textos.cortesia} · ${titulo}`}
      accion={accion}
      confirmar={textos.guardar}
      cancelar={textos.volver}
      cerrar={textos.cerrar}
      completo={motivo.trim() !== ""}
    >
      <CampoDelMotivo textos={textos} valor={motivo} alCambiar={setMotivo} />
    </VentanaDeReservas>
  );
}

function BotonDeCopiar({ texto, accion }: Readonly<{ texto: string; accion: AccionDeFormulario }>) {
  const { error, enCurso, cambiar } = useCambioDeEstado(accion);
  return (
    <>
      <Boton variante="secundaria" alTocar={cambiar} enviando={enCurso}>
        {texto}
      </Boton>
      {error === null ? null : <ErrorDeRespuesta error={error} />}
    </>
  );
}

/** Los botones de una noche: el modelo ya dejó solo lo que el estado y el permiso permiten; sin su acción ligada no se dibuja. */
export function BotonesDeLaNoche({
  titulo,
  noche,
  acciones,
  textos,
}: Readonly<{
  titulo: string;
  noche: NocheDeLaTarjeta;
  acciones: AccionesDeLaNoche;
  textos: TextosDelPrecio;
}>) {
  const deLaNoche = `${titulo} · ${noche.fecha}`;
  return (
    <>
      {!noche.editar || acciones.editar === undefined ? null : (
        <VentanaDeEditarElPrecio
          titulo={deLaNoche}
          accion={acciones.editar}
          textos={textos}
          conceptos={noche.conceptos}
        />
      )}
      {!noche.quitar || acciones.quitar === undefined ? null : (
        <VentanaDeQuitarElPrecio titulo={deLaNoche} accion={acciones.quitar} textos={textos} />
      )}
      {!noche.cortesia || acciones.cortesia === undefined ? null : (
        <VentanaDeCortesia titulo={deLaNoche} accion={acciones.cortesia} textos={textos} />
      )}
      {!noche.copiar || acciones.copiar === undefined ? null : (
        <BotonDeCopiar texto={textos.copiar} accion={acciones.copiar} />
      )}
    </>
  );
}
