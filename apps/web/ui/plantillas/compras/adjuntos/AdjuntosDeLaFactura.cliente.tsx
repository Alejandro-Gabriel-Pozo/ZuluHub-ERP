"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { fechaYHoraParaMostrar } from "../../../../../../src/primitivas/tiempo/instante-para-mostrar";
import { AreaDeTexto } from "../../../componentes/AreaDeTexto";
import { Aviso } from "../../../componentes/Aviso";
import { Boton } from "../../../componentes/Boton.cliente";
import { CampoDeArchivo } from "../../../componentes/CampoDeArchivo";
import {
  HojaDeAccionConMotivo,
  type ResultadoDeHoja,
} from "../../../patrones/HojaDeAccionConMotivo.cliente";
import { Pila } from "../../../primitivas/Pila";
import { Texto } from "../../../primitivas/Texto";
import { subirAdjunto, type AccionesDeSubida, type MotivoDeSubida } from "./subir-adjunto";
import type { TextosDeAdjuntos } from "./textos-de-adjuntos";
import estilos from "../Compras.module.css";

type AdjuntoEnPantalla = Readonly<{
  adjuntoId: string;
  nombre: string;
  registradoEn: string;
  anulacion: Readonly<{ por: string | null; en: string; motivo: string }> | null;
}>;

export type PropsDeAdjuntosDeLaFactura = Readonly<{
  adjuntos: readonly AdjuntoEnPantalla[];
  textos: TextosDeAdjuntos;
  /** El genérico de «no permitido», ya resuelto. */
  noPermitido: string;
  /** La URL firmada de un adjunto; `null` si no se pudo (sin almacén o sin acceso). */
  descargar: (adjuntoId: string) => Promise<string | null>;
  /** Solo para quien puede cargar la factura (y ella no está anulada): sin ello no hay ni selector ni botón de anular. */
  escritura?: Readonly<{
    subida: AccionesDeSubida;
    tamanoMaximo: number;
    aceptar: string;
    /** Por id de adjunto, la acción de anular ya ligada. */
    anular: Readonly<
      Record<string, (previo: ResultadoDeHoja, datos: FormData) => Promise<ResultadoDeHoja>>
    >;
  }>;
}>;

const mensajeDe = (motivo: MotivoDeSubida, textos: TextosDeAdjuntos, noPermitido: string): string =>
  ({
    TIPO: textos.tipoNoAdmitido,
    TAMANO: textos.tamanoInvalido,
    TOPE: textos.tope,
    ALMACEN: textos.almacenNoDisponible,
    NO_PERMITIDO: noPermitido,
    NO_SE_PUDO: textos.noSePudo,
  })[motivo];

/**
 * La sección «Adjuntos» del detalle de una factura: la lista (vigentes y «Anulado», con quién, cuándo y por qué), «Descargar», y para quien puede cargarla, subir y anular. Un solo envío a la vez (un doble clic es UNA subida); el mismo archivo
 * elegido conserva su id al reintentar, así un reintento no duplica. Anular no borra. Qué se puede lo decide el servidor: mostrar no es autorizar.
 */
export function AdjuntosDeLaFactura({
  adjuntos,
  textos,
  noPermitido,
  descargar,
  escritura,
}: PropsDeAdjuntosDeLaFactura) {
  const router = useRouter();
  const ocupado = useRef(false);
  const [elegido, setElegido] = useState<Readonly<{ archivo: File; subidaId: string }> | null>(
    null,
  );
  const [subiendo, setSubiendo] = useState(false);
  const [error, setError] = useState<MotivoDeSubida | null>(null);
  const [vuelta, setVuelta] = useState(0);
  const abriendo = useRef(false);
  const [sinBajar, setSinBajar] = useState<string | null>(null);
  const zona = useRef<HTMLDivElement>(null);

  // Tras subir, el selector se vuelve a montar: el foco vuelve a él y no se pierde.
  useEffect(() => {
    if (vuelta > 0) zona.current?.querySelector("input")?.focus();
  }, [vuelta]);

  const subir = async (): Promise<void> => {
    if (ocupado.current || elegido === null || escritura === undefined) return;
    ocupado.current = true;
    setSubiendo(true);
    setError(null);
    const r = await subirAdjunto(
      elegido.archivo,
      elegido.subidaId,
      escritura.tamanoMaximo,
      escritura.subida,
    );
    ocupado.current = false;
    setSubiendo(false);
    if (!r.ok) {
      setError(r.motivo);
      return;
    }
    setElegido(null);
    setVuelta((v) => v + 1);
    router.refresh();
  };

  const abrir = async (adjuntoId: string): Promise<void> => {
    if (abriendo.current) return;
    abriendo.current = true;
    setSinBajar(null);
    const url = await descargar(adjuntoId).catch(() => null);
    abriendo.current = false;
    if (url === null) setSinBajar(adjuntoId);
    else window.location.assign(url);
  };

  return (
    <section aria-label={textos.titulo}>
      <Pila separacion={3}>
        <Texto como="h2">{textos.titulo}</Texto>
        {adjuntos.length === 0 ? (
          <Texto>{textos.vacio}</Texto>
        ) : (
          <ul className={estilos["lista"]}>
            {adjuntos.map((a) => (
              <li key={a.adjuntoId} className={estilos["tarjeta"]}>
                <span className={estilos["titulo"]}>{a.nombre}</span>
                <span className={estilos["suave"]}>
                  {a.anulacion === null
                    ? fechaYHoraParaMostrar(a.registradoEn)
                    : [
                        textos.anulado,
                        a.anulacion.por,
                        fechaYHoraParaMostrar(a.anulacion.en),
                        a.anulacion.motivo,
                      ]
                        .filter((x) => x !== null)
                        .join(" · ")}
                </span>
                <div className={estilos["acciones"]}>
                  <Boton variante="secundaria" alTocar={() => void abrir(a.adjuntoId)}>
                    {textos.descargar}
                  </Boton>
                  {a.anulacion !== null || escritura?.anular[a.adjuntoId] === undefined ? null : (
                    <HojaDeAccionConMotivo
                      accion={
                        escritura.anular[a.adjuntoId] as NonNullable<
                          (typeof escritura.anular)[string]
                        >
                      }
                      inicial={{ estado: "INICIAL" }}
                      botonDeAbrir={textos.anular}
                      botonDeConfirmar={textos.anular}
                      titulo={textos.anular}
                      textos={{ cancelar: textos.cancelar, cerrar: textos.cerrar }}
                      campo={({ valor, alCambiar }) => (
                        <>
                          <Texto>{a.nombre}</Texto>
                          <AreaDeTexto
                            dato="motivo-de-anulacion-de-compra"
                            etiqueta={textos.motivo}
                            nombre="motivo"
                            valor={valor}
                            alCambiar={alCambiar}
                          />
                        </>
                      )}
                    />
                  )}
                </div>
                {sinBajar === a.adjuntoId ? (
                  <Aviso tono="peligro">
                    <Texto>{textos.almacenNoDisponible}</Texto>
                  </Aviso>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        {error === null ? null : (
          <Aviso tono="peligro">
            <Texto>{mensajeDe(error, textos, noPermitido)}</Texto>
          </Aviso>
        )}
        {escritura === undefined ? null : (
          <div ref={zona}>
            <Pila separacion={3}>
              <CampoDeArchivo
                key={vuelta}
                dato="archivo-adjunto-de-factura"
                etiqueta={textos.archivo}
                nombre="archivo"
                aceptar={escritura.aceptar}
                deshabilitado={subiendo}
                alElegir={(archivo) => {
                  setError(null);
                  setElegido(archivo === null ? null : { archivo, subidaId: crypto.randomUUID() });
                }}
              />
              <Boton
                variante="secundaria"
                deshabilitado={elegido === null}
                enviando={subiendo}
                alTocar={() => void subir()}
              >
                {subiendo
                  ? textos.subiendo
                  : error === "NO_SE_PUDO"
                    ? textos.reintentar
                    : textos.subir}
              </Boton>
            </Pila>
          </div>
        )}
      </Pila>
    </section>
  );
}
