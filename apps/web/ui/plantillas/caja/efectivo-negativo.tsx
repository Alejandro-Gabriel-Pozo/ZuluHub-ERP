import { useState, type ReactNode } from "react";
import type { ErrorPublico } from "../../../../../src/capacidades/experiencia/respuesta";
import type { CodigoDeCaja } from "../../../../../src/capacidades/experiencia/respuesta-de-caja";
import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import { useEsperaTrasElAviso } from "../../patrones/useEsperaTrasElAviso";
import { conImportesDeLaPantalla } from "../../patrones/importes-del-rechazo";
import { Texto } from "../../primitivas/Texto";

/** El aviso, con el importe o sin él (conteo ciego). */
const CODIGOS_DE_AVISO_DE_EFECTIVO: ReadonlySet<string> = new Set([
  "CAJA_EFECTIVO_NEGATIVO_AVISA",
  "CAJA_EFECTIVO_NEGATIVO_A_CIEGAS",
] satisfies CodigoDeCaja[]);

export const esAvisoDeEfectivo = (codigo: string | undefined): boolean =>
  CODIGOS_DE_AVISO_DE_EFECTIVO.has(codigo ?? "");

export type AvisoDeEfectivoNegativo = Readonly<{
  /** El servidor avisó sobre lo que sigue escrito: los botones son «Corregir» y «Registrar igual», y el próximo envío confirma. */
  activo: boolean;
  /** Se llama en cada envío: lo que se confirma es lo que se vio. `false`: el aviso recién apareció y este toque no cuenta; no se envía. */
  alEnviar: () => boolean;
  corregir: () => void;
  /** El rechazo a mostrar, con el importe como el resto de la pantalla; `null` si el aviso ya no corresponde. */
  rechazo: ErrorPublico | null;
  indicacion: ReactNode;
  textoDeCorregir: string;
  textoDeRegistrarIgual: string;
}>;

/**
 * La caja quedaría bajo cero (C10): el primer envío no escribe nada y avisa; «Registrar igual» reenvía confirmando. Cambiar cualquier dato o tocar «Corregir» descarta el aviso, así nadie confirma
 * un importe distinto del que se le mostró. El permiso, el control y el registro de quién siguió son del servidor.
 */
export function useAvisoDeEfectivoNegativo(
  rechazo: ErrorPublico | null,
  loEscrito: unknown,
): AvisoDeEfectivoNegativo {
  const actual = JSON.stringify(loEscrito);
  const [visto, setVisto] = useState<string | null>(null);
  const esDelAviso = esAvisoDeEfectivo(rechazo?.codigo);
  const activo = esDelAviso && visto === actual;
  // Un doble toque o un Enter sostenido no confirma ni descarta lo que nadie llegó a leer (la misma espera de los demás avisos).
  const enEspera = useEsperaTrasElAviso(activo ? rechazo : null);
  return {
    activo,
    alEnviar: () => {
      if (activo && enEspera()) return false;
      setVisto(actual);
      return true;
    },
    corregir: () => {
      if (!enEspera()) setVisto(null);
    },
    rechazo: rechazo === null || (esDelAviso && !activo) ? null : conImportesDeLaPantalla(rechazo),
    indicacion: activo ? <Texto>{texto({}, "caja.aviso.revisa_el_importe")}</Texto> : null,
    textoDeCorregir: texto({}, "caja.accion.corregir"),
    textoDeRegistrarIgual: texto({}, "caja.accion.registrar_igual"),
  };
}

/**
 * Para los formularios que mandan `FormData`: confirma SOLO si la persona estaba viendo el aviso al apretar (lo decide lo que se pintó, no un campo que pueda aparecer a mitad del envío).
 */
export const enviarConfirmando =
  (aviso: AvisoDeEfectivoNegativo, enviar: (datos: FormData) => void) => (datos: FormData) => {
    if (!aviso.alEnviar()) return;
    if (aviso.activo) datos.set("confirmaEfectivoNegativo", "si");
    enviar(datos);
  };
