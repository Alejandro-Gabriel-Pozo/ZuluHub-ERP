"use client";

import type { DatoDeCampo } from "../../../../src/capacidades/datos/registro";
import { CajaDeCampo } from "./CajaDeCampo";
import estilos from "./CampoDeArchivo.module.css";

export type PropsDeCampoDeArchivo = Readonly<{
  /** Qué dato pide el campo: un `IdDeDato` del registro de datos o `"pendiente"` (deuda registrada). Obligatorio: sin dato no hay campo. */
  dato: DatoDeCampo;
  etiqueta: string;
  nombre: string;
  /** Los tipos que ofrece el selector (`accept`): es ayuda, no validación (el servidor lee el CONTENIDO del archivo, no su nombre ni lo que declara el navegador). */
  aceptar?: string | undefined;
  /** Se llama con el archivo elegido (o `null` si se quitó la elección). El archivo NUNCA se lee en el navegador: viaja al servidor tal cual. */
  alElegir?: ((archivo: File | null) => void) | undefined;
  obligatorio?: string | undefined;
  ayuda?: string | undefined;
  error?: string | undefined;
  deshabilitado?: boolean;
}>;

/**
 * Selector de UN archivo con etiqueta visible y el error asociado por ARIA (el control nativo, accesible por teclado y lector de pantalla). No guarda el archivo en el estado de React ni lo lee: quien lo usa lo manda al
 * servidor dentro de un formulario o lo retiene con `alElegir`. Para texto está `Campo`.
 */
export function CampoDeArchivo({
  etiqueta,
  nombre,
  aceptar,
  alElegir,
  obligatorio,
  ayuda,
  error,
  deshabilitado = false,
}: PropsDeCampoDeArchivo) {
  return (
    <CajaDeCampo
      etiqueta={etiqueta}
      obligatorio={obligatorio}
      ayuda={ayuda}
      error={error}
      control={(datos) => (
        <input
          {...datos}
          className={estilos["entrada"]}
          type="file"
          name={nombre}
          accept={aceptar}
          disabled={deshabilitado}
          onChange={(evento) => {
            alElegir?.(evento.target.files?.item(0) ?? null);
          }}
        />
      )}
    />
  );
}
