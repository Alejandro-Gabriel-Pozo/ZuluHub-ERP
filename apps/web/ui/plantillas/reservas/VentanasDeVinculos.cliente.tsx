"use client";

import { useState } from "react";
import { Aviso } from "../../componentes/Aviso";
import { Casilla } from "../../componentes/Casilla";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import type { VinculosArmados } from "./modelo-de-vinculos";
import { Texto } from "../../primitivas/Texto";
import { VentanaDeReservas } from "./VentanaDeReservas.cliente";

type Vincular = NonNullable<NonNullable<VinculosArmados>["vincular"]>;

/**
 * «Vincular sucursales»: una casilla por sucursal. Lo que impide vincular (un tipo sin asignar, una sucursal que ya tiene ese nombre) se dice en la ventana y no se ofrece enviar; el servidor
 * lo vuelve a decidir.
 */
export function VentanaDeVincular({
  vincular,
  accion,
  cancelar,
  cerrar,
}: Readonly<{
  vincular: Vincular;
  accion: AccionDeFormulario;
  cancelar: string;
  cerrar: string;
}>) {
  const [elegidas, setElegidas] = useState<readonly string[]>([]);
  const marcadas = vincular.opciones.filter((o) => elegidas.includes(o.sucursalId));
  return (
    <VentanaDeReservas
      abrir={vincular.abrir}
      titulo={vincular.abrir}
      accion={accion}
      confirmar={vincular.confirmar}
      cancelar={cancelar}
      cerrar={cerrar}
      completo={
        vincular.impedimento === null &&
        marcadas.length > 0 &&
        marcadas.every((o) => o.impedimento === null)
      }
    >
      {vincular.impedimento === null ? null : <Aviso tono="aviso">{vincular.impedimento}</Aviso>}
      {vincular.opciones.map((o) => (
        <Casilla
          key={o.sucursalId}
          dato="sucursales-a-vincular"
          etiqueta={o.nombre}
          nombre="sucursales"
          valor={o.sucursalId}
          marcada={elegidas.includes(o.sucursalId)}
          alCambiar={(marcada) => {
            setElegidas((antes) =>
              marcada ? [...antes, o.sucursalId] : antes.filter((s) => s !== o.sucursalId),
            );
          }}
        />
      ))}
      {marcadas.map((o) =>
        o.impedimento === null ? null : (
          <Aviso key={o.sucursalId} tono="aviso">
            {o.impedimento}
          </Aviso>
        ),
      )}
    </VentanaDeReservas>
  );
}

export function VentanaDeDesvincular({
  abrir,
  sucursal,
  aviso,
  accion,
  cancelar,
  cerrar,
}: Readonly<{
  abrir: string;
  sucursal: string;
  /** «Queda como está y se edita por separado.» */
  aviso: string;
  accion: AccionDeFormulario;
  cancelar: string;
  cerrar: string;
}>) {
  return (
    <VentanaDeReservas
      abrir={abrir}
      abrirDe={sucursal}
      titulo={abrir}
      accion={accion}
      confirmar={abrir}
      cancelar={cancelar}
      cerrar={cerrar}
      completo
      proposito="confirmar"
    >
      <Texto>
        <b>{sucursal}</b>
      </Texto>
      <Texto>{aviso}</Texto>
    </VentanaDeReservas>
  );
}
