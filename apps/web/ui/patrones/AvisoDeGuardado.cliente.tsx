"use client";

import { AvisoDeUnaVez } from "./AvisoDeUnaVez.cliente";
import { PARAMETRO_DE_GUARDADO } from "./guardado";

/** «Guardado», con el aviso de éxito de siempre (`role="status"`: se anuncia sin robar el foco), UNA vez por visita: la marca `?guardado=1` sale de la dirección. */
export function AvisoDeGuardado({ texto }: Readonly<{ texto: string }>) {
  return <AvisoDeUnaVez texto={texto} marca={PARAMETRO_DE_GUARDADO} tono="exito" />;
}
