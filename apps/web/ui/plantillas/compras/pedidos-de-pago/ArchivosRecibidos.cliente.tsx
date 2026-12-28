"use client";

import { useRef, useState } from "react";
import { Aviso } from "../../../componentes/Aviso";
import { Boton } from "../../../componentes/Boton.cliente";
import { Texto } from "../../../primitivas/Texto";
import type { TextosDeRespuestas } from "./textos-de-respuestas";
import estilos from "../Compras.module.css";

export type AdjuntoRecibidoParaMostrar = Readonly<{
  adjuntoId: string;
  nombre: string;
  incrustado: boolean;
  motivo: "FORMATO" | "TAMANO" | "MACROS" | "DANADO" | "CUPO" | null;
}>;

const NOMBRE_DE_IMAGEN = /\.(png|jpe?g|gif|bmp|webp|svg|tiff?)$/i;
/** Una imagen que venía dentro del cuerpo (logos de la firma): va plegada, nunca oculta, porque puede ser un comprobante pegado. */
const esImagenDelCuerpo = (a: AdjuntoRecibidoParaMostrar): boolean =>
  a.incrustado && NOMBRE_DE_IMAGEN.test(a.nombre);

function ListaDeArchivos({
  adjuntos,
  textos,
  sinBajar,
  alDescargar,
}: Readonly<{
  adjuntos: readonly AdjuntoRecibidoParaMostrar[];
  textos: TextosDeRespuestas;
  /** El archivo cuya descarga falló. */
  sinBajar: string | null;
  alDescargar: (adjuntoId: string) => Promise<void>;
}>) {
  return (
    <ul className={estilos["lista"]}>
      {adjuntos.map((a) => (
        <li key={a.adjuntoId} className={estilos["tarjeta"]}>
          <span className={estilos["titulo"]}>{a.nombre}</span>
          {a.motivo === null ? (
            <Boton
              variante="secundaria"
              alTocar={() => void alDescargar(a.adjuntoId)}
              nombreAccesible={`${textos.descargar} ${a.nombre}`}
            >
              {textos.descargar}
            </Boton>
          ) : (
            <span className={estilos["suave"]}>
              {a.motivo === "MACROS"
                ? textos.motivos.MACROS
                : `${textos.noSeGuardo}: ${textos.motivos[a.motivo]}`}
            </span>
          )}
          {sinBajar === a.adjuntoId ? (
            <Aviso tono="peligro">
              <Texto>{textos.noDisponible}</Texto>
            </Aviso>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

/**
 * Los archivos que traía una respuesta: los guardados se bajan; los que no se pudieron guardar lo dicen con su motivo (nada desaparece en silencio). El aviso de una descarga que falló sale debajo de ese archivo.
 */
export function ArchivosRecibidos({
  respuestaId,
  adjuntos,
  textos,
  descargar,
}: Readonly<{
  adjuntos: readonly AdjuntoRecibidoParaMostrar[];
  textos: TextosDeRespuestas;
  descargar: (respuestaId: string, adjuntoId: string) => Promise<string | null>;
  respuestaId: string;
}>) {
  const abriendo = useRef(false);
  const [sinBajar, setSinBajar] = useState<string | null>(null);

  const abrir = async (adjuntoId: string): Promise<void> => {
    if (abriendo.current) return;
    abriendo.current = true;
    setSinBajar(null);
    const url = await descargar(respuestaId, adjuntoId).catch(() => null);
    abriendo.current = false;
    if (url === null) setSinBajar(adjuntoId);
    else window.location.assign(url);
  };

  const delCuerpo = adjuntos.filter(esImagenDelCuerpo);
  const comunes = adjuntos.filter((a) => !esImagenDelCuerpo(a));
  return (
    <>
      {comunes.length === 0 ? null : (
        <ListaDeArchivos
          adjuntos={comunes}
          textos={textos}
          sinBajar={sinBajar}
          alDescargar={abrir}
        />
      )}
      {delCuerpo.length === 0 ? null : (
        <details className={estilos["plegable"]}>
          <summary className={estilos["suave"]}>
            {textos.imagenesDelCorreo.replace("{cantidad}", String(delCuerpo.length))}
          </summary>
          <ListaDeArchivos
            adjuntos={delCuerpo}
            textos={textos}
            sinBajar={sinBajar}
            alDescargar={abrir}
          />
        </details>
      )}
    </>
  );
}
