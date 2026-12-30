"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import type { ErrorPublico } from "../../../../../src/capacidades/experiencia/respuesta";
import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import { Aviso } from "../../componentes/Aviso";
import { Boton } from "../../componentes/Boton.cliente";
import { ErrorDelDetalle } from "../../patrones/ErrorDelDetalle";
import { Superposicion } from "../../patrones/Superposicion";
import { Pila } from "../../primitivas/Pila";

/** Una acción ya ligada a su comprobante: del navegador no viaja nada. */
export type AccionDeGestion = () => Promise<
  | Readonly<{ ok: true; enProceso?: boolean | undefined }>
  | Readonly<{ ok: false; error: ErrorPublico }>
>;

/** Si ARCA tarda más de lo que se espera al tocar, la pantalla se vuelve a leer sola una vez, pasado el tope de una autorización. */
const RELECTURA_DE_LO_QUE_SIGUE_EN_PROCESO_EN_MS = 25_000;

/** Lo que se ofrece: permitida, o apagada con a quién pedírselo (DEC-PAN-138). */
export type OfertaDeGestion = Readonly<{
  permitida: boolean;
  motivo: string | null;
  accion: AccionDeGestion;
}>;

export type PropsDeAccionesDelComprobante = Readonly<{
  /** `null`: la acción no corresponde a este comprobante. */
  resincronizar: OfertaDeGestion | null;
  reintentar: OfertaDeGestion | null;
  descartar: OfertaDeGestion | null;
  diccionario?: DiccionarioResuelto;
}>;

function BotonDeGestion({
  oferta,
  rotulo,
  variante,
  enviando,
  alTocar,
}: Readonly<{
  oferta: OfertaDeGestion;
  rotulo: string;
  variante: "primaria" | "peligro";
  enviando: boolean;
  alTocar: () => void;
}>) {
  return oferta.permitida ? (
    <Boton variante={variante} deshabilitado={enviando} alTocar={alTocar}>
      {rotulo}
    </Boton>
  ) : (
    <Boton variante={variante} deshabilitado motivo={oferta.motivo ?? undefined}>
      {rotulo}
    </Boton>
  );
}

/**
 * Resincronizar, reintentar y descartar un comprobante trabado. No piden número ni motivo (dueño, 29/12/2026). Mientras una se envía ninguna se puede tocar; descartar se confirma porque no se deshace.
 * Con respuesta, buena o mala, la pantalla se vuelve a leer (otra persona pudo actuar antes); sin respuesta se avisa y queda como está.
 */
export function AccionesDelComprobante({
  resincronizar,
  reintentar,
  descartar,
  diccionario = {},
}: PropsDeAccionesDelComprobante) {
  const router = useRouter();
  const [enviando, empezar] = useTransition();
  const [confirmando, setConfirmando] = useState(false);
  const [error, setError] = useState<ErrorPublico | null>(null);
  const [sinRespuesta, setSinRespuesta] = useState(false);
  // Varios toques seguidos caen antes de que la pantalla se vuelva a dibujar: el freno no puede ser solo el estado.
  const enVuelo = useRef(false);
  const relectura = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(relectura.current), []);

  function enviar(accion: AccionDeGestion): void {
    if (enVuelo.current) return;
    enVuelo.current = true;
    empezar(async () => {
      setError(null);
      setSinRespuesta(false);
      try {
        const r = await accion();
        if (!r.ok) setError(r.error);
        else if (r.enProceso === true) {
          clearTimeout(relectura.current);
          relectura.current = setTimeout(() => {
            // Sin conexión no se relee: se perdería la pantalla (igual que al tocar).
            if (navigator.onLine) router.refresh();
          }, RELECTURA_DE_LO_QUE_SIGUE_EN_PROCESO_EN_MS);
        }
        // Solo con respuesta se vuelve a leer: sin conexión, releer perdería la pantalla.
        router.refresh();
      } catch {
        setSinRespuesta(true);
      }
      enVuelo.current = false;
      setConfirmando(false);
    });
  }

  if (resincronizar === null && reintentar === null && descartar === null) return null;
  const rotuloDeDescartar = texto(diccionario, "fiscal.pantalla.accion_descartar");
  return (
    <Pila separacion={3}>
      {error === null ? null : <ErrorDelDetalle error={error} diccionario={diccionario} />}
      {sinRespuesta ? (
        <Aviso tono="aviso">{texto(diccionario, "conexion.no_se_puede_enviar")}</Aviso>
      ) : null}
      {resincronizar === null ? null : (
        <BotonDeGestion
          oferta={resincronizar}
          rotulo={texto(diccionario, "fiscal.pantalla.accion_resincronizar")}
          variante="primaria"
          enviando={enviando}
          alTocar={() => enviar(resincronizar.accion)}
        />
      )}
      {reintentar === null ? null : (
        <BotonDeGestion
          oferta={reintentar}
          rotulo={texto(diccionario, "estado.reintentar")}
          variante="primaria"
          enviando={enviando}
          alTocar={() => enviar(reintentar.accion)}
        />
      )}
      {descartar === null ? null : (
        <BotonDeGestion
          oferta={descartar}
          rotulo={rotuloDeDescartar}
          variante="peligro"
          enviando={enviando}
          alTocar={() => setConfirmando(true)}
        />
      )}
      {descartar === null ? null : (
        <Superposicion
          abierta={confirmando}
          proposito="confirmar"
          titulo={rotuloDeDescartar}
          alCerrar={() => setConfirmando(false)}
          cerrable={!enviando}
          etiquetaDeCerrar={texto(diccionario, "vidriera.producto.cerrar")}
        >
          <Pila separacion={3}>
            <Boton variante="secundaria" alTocar={() => setConfirmando(false)}>
              {texto(diccionario, "caja.accion.cancelar")}
            </Boton>
            <Boton variante="peligro" enviando={enviando} alTocar={() => enviar(descartar.accion)}>
              {rotuloDeDescartar}
            </Boton>
          </Pila>
        </Superposicion>
      )}
    </Pila>
  );
}
