"use client";

import { useMemo, useState } from "react";
import { BotonDeEnvio } from "../../patrones/BotonDeEnvio.cliente";
import {
  FormularioDeAccion,
  type AccionDeFormulario,
} from "../../patrones/FormularioDeAccion.cliente";
import { useEsperaTrasElAviso } from "../../patrones/useEsperaTrasElAviso";

/**
 * «Marcar como revisado» o «Desmarcar» de una fila. La acción ya trae qué se marca, cómo se vio y su clave: apretar dos veces no suma nada.
 *
 * Al cambiar la marca el botón pasa a decir lo contrario en el mismo lugar: un momento no toma toques, para que un doble toque no deshaga lo recién hecho.
 * Sin permiso (`ofrecer` en `false`) no hay botón, pero sigue montado: si se perdió con la pantalla abierta, el motivo del rechazo queda a la vista.
 */
export function BotonDeRevision({
  accion,
  texto,
  numeroDeRevision,
  ofrecer,
}: {
  accion: AccionDeFormulario;
  texto: string;
  numeroDeRevision: number;
  ofrecer: boolean;
}) {
  const [alAparecer] = useState(numeroDeRevision);
  const cambio = useMemo(
    () => (numeroDeRevision === alAparecer ? null : { numeroDeRevision }),
    [numeroDeRevision, alAparecer],
  );
  const recienCambiado = useEsperaTrasElAviso(cambio);
  return (
    <div
      onClickCapture={(evento) => {
        if (recienCambiado()) evento.preventDefault();
      }}
    >
      <FormularioDeAccion accion={accion}>
        {ofrecer ? (
          <BotonDeEnvio variante="secundaria" ancho="completo" textoEnviando={texto}>
            {texto}
          </BotonDeEnvio>
        ) : null}
      </FormularioDeAccion>
    </div>
  );
}
