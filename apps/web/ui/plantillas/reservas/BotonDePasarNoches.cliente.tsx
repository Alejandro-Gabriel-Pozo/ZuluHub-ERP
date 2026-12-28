"use client";

import { useEffect, useRef } from "react";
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
  const donde = useRef<HTMLDivElement>(null);
  // Con la lista larga el error puede quedar fuera de la vista: se lo acerca sin mover el foco.
  useEffect(() => {
    if (error !== null) donde.current?.scrollIntoView({ block: "nearest" });
  }, [error]);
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
      {error === null ? null : (
        <div ref={donde}>
          <ErrorDeRespuesta error={error} />
        </div>
      )}
    </>
  );
}
