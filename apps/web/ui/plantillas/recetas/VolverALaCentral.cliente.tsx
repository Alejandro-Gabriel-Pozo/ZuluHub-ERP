"use client";

import { BotonDeEnvio } from "../../patrones/BotonDeEnvio.cliente";
import {
  FormularioDeAccion,
  type AccionDeFormulario,
} from "../../patrones/FormularioDeAccion.cliente";

export type PropsDeVolverALaCentral = Readonly<{
  texto: string;
  /** `volverALaCentralAccion` con el producto y la última versión propia que se vio ya ligados (`bind`); la sucursal la decide el servidor al actuar. */
  accion: AccionDeFormulario;
}>;

/**
 * «Volver a la central» (ficha de una receta propia): la sucursal vuelve a usar la receta de la central. No pide confirmar porque no borra nada (el historial de propias queda y otra propia se puede guardar
 * después). No valida nada: el permiso, el alcance y la versión los decide el servidor y su motivo sale debajo del botón con el patrón común. Mientras envía no se puede volver a tocar; repetirlo no duplica.
 */
export function VolverALaCentral({ texto, accion }: PropsDeVolverALaCentral) {
  return (
    <FormularioDeAccion accion={accion}>
      <BotonDeEnvio variante="secundaria">{texto}</BotonDeEnvio>
    </FormularioDeAccion>
  );
}
