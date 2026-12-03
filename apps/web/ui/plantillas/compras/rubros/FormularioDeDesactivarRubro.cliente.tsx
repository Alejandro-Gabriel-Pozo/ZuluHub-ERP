"use client";

import { BotonDeEnvio } from "../../../patrones/BotonDeEnvio.cliente";
import {
  FormularioDeAccion,
  type AccionDeFormulario,
} from "../../../patrones/FormularioDeAccion.cliente";

export type PropsDeFormularioDeDesactivarRubro = Readonly<{
  /** `desactivarRubroAccion` con el rubro y la versión que se vio ya ligados (`.bind`): no viajan en un campo. */
  accion: AccionDeFormulario;
  desactivar: string;
}>;

/** «Desactivar» un rubro: un botón sin campos. El segundo toque se ignora mientras la acción corre y repetirlo después no cambia nada (el servidor lo reconoce); un error sale debajo con el patrón común. */
export function FormularioDeDesactivarRubro({
  accion,
  desactivar,
}: PropsDeFormularioDeDesactivarRubro) {
  return (
    <FormularioDeAccion accion={accion}>
      <BotonDeEnvio variante="secundaria">{desactivar}</BotonDeEnvio>
    </FormularioDeAccion>
  );
}
