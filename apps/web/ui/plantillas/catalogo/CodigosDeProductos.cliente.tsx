"use client";

import { useRef, useState } from "react";
import type { ErrorPublico } from "../../../../../src/capacidades/experiencia/respuesta";
import { Aviso } from "../../componentes/Aviso";
import { Boton } from "../../componentes/Boton.cliente";
import { Campo } from "../../componentes/Campo";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import { Pila } from "../../primitivas/Pila";
import estilos from "./CodigosDeProductos.module.css";
import {
  aplicarLosResultados,
  filasParaEnviar,
  mensajeDeLaFila,
  type CodigosArmados,
  type FilaParaEnviar,
  type ResultadoDeCodigo,
} from "./modelo-de-codigos-de-producto";

/** Lo que devuelve la acción de servidor: un error del pedido entero o el resultado de cada fila mandada, en el mismo orden. */
export type ResultadoDeLaAsignacion = Readonly<
  { error: ErrorPublico } | { error: null; resultados: readonly ResultadoDeCodigo[] }
>;

export type PropsDeCodigosDeProductos = Readonly<{
  codigos: CodigosArmados;
  /** Los productos activos sin código, como los leyó el servidor (id y nombre). */
  productos: readonly Readonly<{ id: string; nombre: string }>[];
  /** La acción de servidor de la asignación masiva (`asignarCodigosDeProductoAccion`). */
  guardar: (filas: readonly FilaParaEnviar[]) => Promise<ResultadoDeLaAsignacion>;
}>;

/**
 * «Códigos de producto» (17/12/2026): una fila por producto sin código, con su campo «Código interno», y un solo «Guardar» que completa los escritos de una vez. Las filas guardadas salen de la lista
 * (el servidor la vuelve a leer al terminar la acción); cada una que no, queda con su motivo. Las filas vacías no se mandan; repetir «Guardar» no duplica nada (el servidor responde lo mismo sin escribir)
 * y el segundo toque mientras se envía se ignora. Qué es válido, repetido o ya cargado lo decide el servidor: acá no se valida nada.
 */
export function CodigosDeProductos({ codigos, productos, guardar }: PropsDeCodigosDeProductos) {
  const { textos, largoMaximo } = codigos;
  const [valores, setValores] = useState<Readonly<Record<string, string>>>({});
  const [motivos, setMotivos] = useState<Readonly<Record<string, ResultadoDeCodigo>>>({});
  const [errorDelPedido, setErrorDelPedido] = useState<ErrorPublico | null>(null);
  const [enviando, setEnviando] = useState(false);
  /** El segundo toque no manda un segundo envío: el estado se actualiza después del toque, la marca no. */
  const enCurso = useRef(false);
  const enviadas = filasParaEnviar(productos, valores);

  const guardarTodas = async () => {
    if (enCurso.current || enviadas.length === 0) return;
    enCurso.current = true;
    setEnviando(true);
    setErrorDelPedido(null);
    try {
      const r = await guardar(enviadas);
      if (r.error !== null) {
        setErrorDelPedido(r.error);
        return;
      }
      const despues = aplicarLosResultados(valores, enviadas, r.resultados);
      setValores(despues.valores);
      setMotivos(despues.motivos);
    } finally {
      enCurso.current = false;
      setEnviando(false);
    }
  };

  if (productos.length === 0) return <Aviso tono="info">{textos.sinResultados}</Aviso>;

  return (
    <form
      onSubmit={(evento) => {
        evento.preventDefault();
        void guardarTodas();
      }}
    >
      <Pila separacion={3}>
        {productos.map((p) => {
          const motivo = motivos[p.id];
          return (
            <fieldset key={p.id} className={estilos["fila"]}>
              <legend>{p.nombre}</legend>
              <Campo
                dato="codigo-interno-de-producto"
                etiqueta={textos.codigo}
                autoComplete="off"
                autoCapitalize="off"
                largoMaximo={largoMaximo}
                valor={valores[p.id] ?? ""}
                alCambiar={(valor) => {
                  setValores((actuales) => ({ ...actuales, [p.id]: valor }));
                }}
                error={
                  motivo === undefined ? undefined : (mensajeDeLaFila(motivo, textos) ?? undefined)
                }
                deshabilitado={enviando}
              />
            </fieldset>
          );
        })}
        {errorDelPedido === null ? null : <ErrorDeRespuesta error={errorDelPedido} />}
        <Boton tipo="submit" enviando={enviando} deshabilitado={enviadas.length === 0}>
          {textos.guardar}
        </Boton>
      </Pila>
    </form>
  );
}
