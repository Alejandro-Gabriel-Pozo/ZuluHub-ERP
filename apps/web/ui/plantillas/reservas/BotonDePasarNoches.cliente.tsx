"use client";

import { Boton } from "../../componentes/Boton.cliente";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { useCambioDeEstado } from "./useCambioDeEstado";

/** «Pasar las noches a la cuenta»: un doble toque es un envío; sin permiso sale apagado y dice cuál pedir (DEC-PAN-138). */
export function BotonDePasarNoches({
  texto,
  accion,
  motivo,
}: Readonly<{
  texto: string;
  /** Ausente si la persona no puede. */
  accion: AccionDeFormulario | undefined;
  motivo?: string | null | undefined;
}>) {
  const { error, enCurso, cambiar } = useCambioDeEstado(
    accion ?? ((anterior) => Promise.resolve(anterior)),
  );
  return (
    <>
      <Boton
        ancho="completo"
        deshabilitado={accion === undefined}
        motivo={accion === undefined ? (motivo ?? undefined) : undefined}
        enviando={enCurso}
        alTocar={() => {
          if (!enCurso) cambiar();
        }}
      >
        {texto}
      </Boton>
      {error === null ? null : <ErrorDeRespuesta error={error} />}
    </>
  );
}
