"use client";

import { useState } from "react";
import { Boton } from "../../componentes/Boton.cliente";
import { Casilla } from "../../componentes/Casilla";
import { GrupoDeOpciones } from "../../componentes/GrupoDeOpciones";
import { BotonDeEnvio } from "../../patrones/BotonDeEnvio.cliente";
import {
  FormularioDeAccion,
  type AccionDeFormulario,
} from "../../patrones/FormularioDeAccion.cliente";
import { useAvisarCambiosDeLaFamilia } from "./CambiosDeLaFamilia.cliente";
import type { FichaDeFamiliaArmada } from "./modelo-de-familia";

export type PropsDeFormularioDeInterruptoresDeFamilia = Readonly<{
  interruptores: FichaDeFamiliaArmada["interruptores"];
  /** `guardarInterruptoresDeFamiliaAccion` con la familia y la versión que se vieron ya ligadas (`bind`): ni el id ni la versión viajan en un campo. */
  accion: AccionDeFormulario;
}>;

/**
 * Los interruptores «Agrupar en la carta», «Agrupar en el POS» y «Mayor precio primero» de la ficha de una familia (maqueta `familias.html`), la forma de mostrarla en la carta (tres opciones; ninguna marcada hasta que alguien
 * elige y sin volver a «sin elegir») y «Guardar». La marcada viaja como `on` y la desmarcada no
 * viaja: el servidor lo lee como el ESTADO que se quiere (no un alternar), así repetir el envío es inocuo. Mientras envía el botón no se puede volver a tocar. Sin permiso «Guardar» sale
 * apagado y las casillas se ven con su estado real, sin cambiar (solo una ayuda: el guard decide; DEC-0346). Un rechazo (versión vieja, sin permiso) sale debajo con el patrón común.
 */
export function FormularioDeInterruptoresDeFamilia({
  interruptores,
  accion,
}: PropsDeFormularioDeInterruptoresDeFamilia) {
  const [carta, setCarta] = useState(interruptores.carta.marcada);
  const [pos, setPos] = useState(interruptores.pos.marcada);
  const [mayorPrecio, setMayorPrecio] = useState(interruptores.mayorPrecio.marcada);
  const [forma, setForma] = useState<string | null>(interruptores.forma.elegida);
  // Se compara contra lo que entregó el servidor: al guardar, la página vuelve a leerse y el aviso desaparece solo.
  useAvisarCambiosDeLaFamilia(
    carta !== interruptores.carta.marcada ||
      pos !== interruptores.pos.marcada ||
      mayorPrecio !== interruptores.mayorPrecio.marcada ||
      forma !== interruptores.forma.elegida,
  );
  // La forma elegida viaja solo si hay una (sin elegir no se manda nada y rige la regla automática); lo demás lo arma el navegador desde las casillas.
  const enviar: AccionDeFormulario = (previo, datos) => {
    // Se arma de nuevo: las opciones del grupo también viajan con un nombre propio del navegador que el servidor no espera.
    const pedido = new FormData();
    for (const nombre of ["agruparEnCarta", "agruparEnPos", "mayorPrecioPrimero"]) {
      const valor = datos.get(nombre);
      if (valor !== null) pedido.set(nombre, valor);
    }
    // Sin carta la casilla no se dibuja, y «ausente» el servidor lo lee como destildada: se manda lo guardado.
    if (!interruptores.carta.visible && carta) pedido.set("agruparEnCarta", "on");
    if (forma !== null) pedido.set("formaEnLaCarta", forma);
    return accion(previo, pedido);
  };
  return (
    <FormularioDeAccion accion={enviar}>
      {interruptores.carta.visible ? (
        <Casilla
          dato="agrupar-familia-en-carta"
          etiqueta={interruptores.carta.etiqueta}
          nombre="agruparEnCarta"
          marcada={carta}
          alCambiar={setCarta}
          apagada={!interruptores.puede}
        />
      ) : null}
      <Casilla
        dato="agrupar-familia-en-pos"
        etiqueta={interruptores.pos.etiqueta}
        nombre="agruparEnPos"
        marcada={pos}
        alCambiar={setPos}
        apagada={!interruptores.puede}
      />
      <Casilla
        dato="mayor-precio-primero-de-la-familia"
        etiqueta={interruptores.mayorPrecio.etiqueta}
        nombre="mayorPrecioPrimero"
        marcada={mayorPrecio}
        alCambiar={setMayorPrecio}
        apagada={!interruptores.puede}
      />
      {interruptores.forma.visible ? (
        <GrupoDeOpciones
          dato="forma-de-familia-en-la-carta"
          nombre={interruptores.forma.rotulo}
          varias={false}
          opciones={interruptores.forma.opciones}
          valor={forma === null ? [] : [forma]}
          alCambiar={(v) => {
            setForma(v[0] ?? null);
          }}
          deshabilitado={!interruptores.puede}
        />
      ) : null}
      {interruptores.puede ? (
        <BotonDeEnvio>{interruptores.guardar}</BotonDeEnvio>
      ) : (
        <Boton deshabilitado>{interruptores.guardar}</Boton>
      )}
    </FormularioDeAccion>
  );
}
