"use client";

import { useState } from "react";
import { Aviso } from "../../componentes/Aviso";
import { Boton } from "../../componentes/Boton.cliente";
import { Campo } from "../../componentes/Campo";
import {
  esCantidadDePersonas,
  pasaDeLasSillas,
  type TextosDeLaCapacidad,
} from "./modelo-de-la-capacidad";

export type PropsDeAbrirLaMesa = Readonly<{
  /** «Mesa libre» y «Tomar pedido», ya resueltos. */
  textos: Readonly<{ mesaLibre: string; tomarPedido: string }>;
  textosDeCapacidad: TextosDeLaCapacidad;
  /** Las sillas de la mesa (`null` = sin cargar): con más comensales que ellas se avisa, sin bloquear. */
  sillas: number | null;
  ocupado: boolean;
  /** «Tomar pedido» con los comensales que se escribieron (texto de dígitos). */
  alTomar: (comensales: string) => void;
}>;

/**
 * Mesa libre → «Comensales» y «Tomar pedido» (dueño, 02/12/2026): los comensales son obligatorios y NO tienen valor por defecto (un número inventado sesga la medición), así que «Tomar pedido» sale apagado
 * hasta que se escribe uno. Si hay más comensales que sillas se avisa («Hay más comensales que sillas») y se deja abrir: queda registrado. El rango lo decide el servidor.
 */
export function AbrirLaMesa({
  textos,
  textosDeCapacidad,
  sillas,
  ocupado,
  alTomar,
}: PropsDeAbrirLaMesa) {
  const [comensales, setComensales] = useState("");
  return (
    <>
      <p>{textos.mesaLibre}</p>
      <Campo
        dato="comensales-de-la-cuenta"
        etiqueta={textosDeCapacidad.comensales}
        nombre="comensales"
        valor={comensales}
        alCambiar={setComensales}
        inputMode="numeric"
        autoComplete="off"
        deshabilitado={ocupado}
      />
      {pasaDeLasSillas(comensales, sillas) ? (
        <Aviso tono="aviso">{textosDeCapacidad.hayMasComensalesQueSillas}</Aviso>
      ) : null}
      <Boton
        enviando={ocupado}
        deshabilitado={!esCantidadDePersonas(comensales)}
        alTocar={() => {
          alTomar(comensales);
        }}
      >
        {textos.tomarPedido}
      </Boton>
    </>
  );
}
