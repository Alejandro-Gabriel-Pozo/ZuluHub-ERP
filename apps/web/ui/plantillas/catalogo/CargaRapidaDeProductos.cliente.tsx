"use client";

import { useEffect, useRef, useState } from "react";
import { Boton } from "../../componentes/Boton.cliente";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import { Pila } from "../../primitivas/Pila";
import type { ErrorPublico } from "../../../../../src/capacidades/experiencia/respuesta";
import { CamposDeAltaRapida } from "./CamposDeAltaRapida.cliente";
import estilos from "./CargaRapidaDeProductos.module.css";
import {
  aplicarLosResultados,
  filaEnBlanco,
  filasParaEnviar,
  pedidoDeLaFila,
  type CargaRapidaArmada,
  type FilaDeLaCarga,
  type ResultadoDeFilaDeLaCarga,
} from "./modelo-de-carga-rapida";

/** Lo que devuelve la acción de servidor: un error del pedido entero o el resultado de cada fila mandada, en el mismo orden. */
export type ResultadoDeLaCarga = Readonly<
  { error: ErrorPublico } | { error: null; filas: readonly ResultadoDeFilaDeLaCarga[] }
>;

export type PropsDeCargaRapidaDeProductos = Readonly<{
  carga: CargaRapidaArmada;
  /** La acción de servidor de la carga rápida (`cargaRapidaDeProductosAccion`): si todas las filas quedan bien, el servidor lleva a la lista de productos. */
  guardar: (filas: readonly ReturnType<typeof pedidoDeLaFila>[]) => Promise<ResultadoDeLaCarga>;
}>;

/**
 * La carga rápida de productos (DEC-PRO-013): una fila por producto con «¿Qué es?», «Nombre» y «Unidad»; «Agregar» suma otra fila y «Quitar» saca una; «Guardar» da de alta TODAS con el alta rápida de siempre.
 * Cada fila se guarda sola: una con error (nombre repetido, sin permiso…) queda con el mismo mensaje del alta y las demás se guardan igual; las que se guardaron salen de la pantalla. Repetir «Guardar» no
 * duplica nada: cada fila lleva su clave de creación y el servidor devuelve la ya creada; el segundo toque mientras se envía se ignora. Las filas sin nombre no se mandan. Si todas quedan bien el servidor
 * lleva a la lista de productos (esta pantalla se va). Qué es válido y quién puede lo decide el servidor: acá no se valida nada.
 */
export function CargaRapidaDeProductos({ carga, guardar }: PropsDeCargaRapidaDeProductos) {
  const { textos, opciones } = carga;
  const [filas, setFilas] = useState<readonly FilaDeLaCarga[]>(() => [
    filaEnBlanco("f0", crypto.randomUUID(), opciones),
  ]);
  const [siguiente, setSiguiente] = useState(1);
  const [errorDelPedido, setErrorDelPedido] = useState<ErrorPublico | null>(null);
  const [enviando, setEnviando] = useState(false);
  /** El segundo toque no manda un segundo envío: el estado se actualiza después del toque, la marca no. */
  const enCurso = useRef(false);
  /** La fila recién agregada: el foco va a su primer campo. */
  const [aEnfocar, setAEnfocar] = useState<string | null>(null);

  useEffect(() => {
    if (aEnfocar === null) return;
    document
      .querySelector<HTMLElement>(`#fila-${aEnfocar} select, #fila-${aEnfocar} input`)
      ?.focus();
  }, [aEnfocar]);

  const cambiar = (
    clave: string,
    cambio: Partial<Pick<FilaDeLaCarga, "clase" | "nombre" | "unidad">>,
  ) => {
    setFilas((actuales) => actuales.map((f) => (f.clave === clave ? { ...f, ...cambio } : f)));
  };

  const agregar = () => {
    const clave = `f${String(siguiente)}`;
    setFilas((actuales) => [...actuales, filaEnBlanco(clave, crypto.randomUUID(), opciones)]);
    setSiguiente(siguiente + 1);
    setAEnfocar(clave);
  };

  const enviadas = filasParaEnviar(filas);

  const guardarTodas = async () => {
    if (enCurso.current || enviadas.length === 0) return;
    enCurso.current = true;
    setEnviando(true);
    setErrorDelPedido(null);
    try {
      const r = await guardar(enviadas.map(pedidoDeLaFila));
      if (r.error !== null) {
        setErrorDelPedido(r.error);
        return;
      }
      setFilas((actuales) => {
        const quedan = aplicarLosResultados(actuales, enviadas, r.filas);
        // Sin ninguna fila (todas se guardaron) la pantalla queda con una en blanco para seguir cargando.
        return quedan.length > 0
          ? quedan
          : [filaEnBlanco(`f${String(siguiente)}`, crypto.randomUUID(), opciones)];
      });
      setSiguiente((n) => n + 1);
    } finally {
      enCurso.current = false;
      setEnviando(false);
    }
  };

  return (
    <form
      onSubmit={(evento) => {
        evento.preventDefault();
        void guardarTodas();
      }}
    >
      <Pila separacion={3}>
        {filas.map((f) => (
          <fieldset key={f.clave} id={`fila-${f.clave}`} className={estilos["fila"]}>
            <CamposDeAltaRapida
              textos={textos}
              opciones={opciones}
              valores={{ clase: f.clase, nombre: f.nombre, unidad: f.unidad }}
              alCambiar={(cambio) => {
                cambiar(f.clave, cambio);
              }}
              deshabilitado={enviando}
            />
            {f.error === null ? null : <ErrorDeRespuesta error={f.error} />}
            {f.sinControlar ? <p role="status">{textos.sinControlDeStock}</p> : null}
            <div>
              <Boton
                variante="secundaria"
                deshabilitado={enviando || filas.length === 1}
                alTocar={() => {
                  setFilas((actuales) => actuales.filter((x) => x.clave !== f.clave));
                }}
              >
                {textos.quitar}
              </Boton>
            </div>
          </fieldset>
        ))}
        <div>
          <Boton variante="secundaria" deshabilitado={enviando} alTocar={agregar}>
            {textos.agregar}
          </Boton>
        </div>
        {errorDelPedido === null ? null : <ErrorDeRespuesta error={errorDelPedido} />}
        <Boton tipo="submit" enviando={enviando} deshabilitado={enviadas.length === 0}>
          {textos.guardar}
        </Boton>
      </Pila>
    </form>
  );
}
