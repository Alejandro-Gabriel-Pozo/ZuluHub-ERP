"use client";

import { BotonDeEnvio } from "../../patrones/BotonDeEnvio.cliente";
import {
  FormularioDeAccion,
  type AccionDeFormulario,
} from "../../patrones/FormularioDeAccion.cliente";

/** «Marcar como revisado» o «Desmarcar» de una fila. La acción ya trae qué se marca, cómo se vio y su clave: apretar dos veces no suma nada. */
export function BotonDeRevision({ accion, texto }: { accion: AccionDeFormulario; texto: string }) {
  return (
    <FormularioDeAccion accion={accion}>
      <BotonDeEnvio variante="secundaria" textoEnviando={texto}>
        {texto}
      </BotonDeEnvio>
    </FormularioDeAccion>
  );
}
