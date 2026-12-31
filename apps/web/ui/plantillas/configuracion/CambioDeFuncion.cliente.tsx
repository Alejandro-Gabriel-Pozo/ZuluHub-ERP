"use client";

import { useMemo, useState } from "react";
import { BotonDeEnvio } from "../../patrones/BotonDeEnvio.cliente";
import {
  FormularioDeAccion,
  type AccionDeFormulario,
} from "../../patrones/FormularioDeAccion.cliente";
import { useEsperaTrasElAviso } from "../../patrones/useEsperaTrasElAviso";

/**
 * «Encender» / «Apagar». El formulario NO se rearma al cambiar el número: así queda a la vista «Los datos cambiaron…». Como el botón contrario aparece en el mismo lugar, justo después de un cambio los toques
 * no cuentan (decisión 171). Previene: que un doble toque deje la función al revés de lo que la persona cree.
 */
export function CambioDeFuncion({
  accion,
  numero,
  boton,
  encendida,
}: Readonly<{
  accion: AccionDeFormulario;
  /** El número del último cambio que muestra la pantalla. */
  numero: number;
  boton: string;
  encendida: boolean;
}>) {
  const [alAbrir] = useState(numero);
  const cambiada = useMemo(() => (numero === alAbrir ? null : { numero }), [numero, alAbrir]);
  const recienCambiada = useEsperaTrasElAviso(cambiada);
  return (
    <div
      onClickCapture={(evento) => {
        if (!recienCambiada()) return;
        evento.preventDefault();
        evento.stopPropagation();
      }}
    >
      <FormularioDeAccion accion={accion}>
        <BotonDeEnvio variante={encendida ? "secundaria" : "primaria"}>{boton}</BotonDeEnvio>
      </FormularioDeAccion>
    </div>
  );
}
