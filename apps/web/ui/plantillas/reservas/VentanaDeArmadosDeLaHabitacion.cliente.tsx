"use client";

import { useState } from "react";
import { GrupoDeOpciones } from "../../componentes/GrupoDeOpciones";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import type { OpcionDeGrupo } from "./modelo-de-armados";
import type { TextosDeLasVentanas } from "./modelo-de-reservas";
import { VentanaDeReservas } from "./VentanaDeReservas.cliente";

/**
 * La ventana del botón «Armados» de una habitación (maqueta v3 del dueño, DEC-RES-040): los armados del catálogo con una casilla cada uno, las marcadas son los que admite la habitación. Se guarda
 * el conjunto final (dejar todas sin marcar es «Sin armados»); si algo no se puede (un armado que excede el tipo, uno con estadías abiertas) lo decide el servidor y vuelve con su texto. Las
 * elegidas viajan como `armadoIds`, una por cada casilla marcada.
 */
export function VentanaDeArmadosDeLaHabitacion({
  abrir,
  titulo,
  grupo,
  accion,
  textos,
  opciones,
  elegidos,
}: Readonly<{
  abrir: string;
  titulo: string;
  grupo: string;
  accion: AccionDeFormulario;
  textos: TextosDeLasVentanas;
  opciones: readonly OpcionDeGrupo[];
  elegidos: readonly string[];
}>) {
  const [armadoIds, setArmadoIds] = useState<readonly string[]>(elegidos);
  // Las casillas del grupo viajan con un nombre propio del navegador que el servidor no espera: el pedido se arma de nuevo con lo que se eligió.
  const enviar: AccionDeFormulario = (previo) => {
    const pedido = new FormData();
    for (const id of armadoIds) pedido.append("armadoIds", id);
    return accion(previo, pedido);
  };
  return (
    <VentanaDeReservas
      abrir={abrir}
      titulo={titulo}
      accion={enviar}
      confirmar={textos.guardar}
      cancelar={textos.cancelar}
      cerrar={textos.cerrar}
      completo
    >
      <GrupoDeOpciones
        dato="armados-de-la-habitacion"
        nombre={grupo}
        varias
        opciones={opciones}
        valor={armadoIds}
        alCambiar={setArmadoIds}
      />
    </VentanaDeReservas>
  );
}
