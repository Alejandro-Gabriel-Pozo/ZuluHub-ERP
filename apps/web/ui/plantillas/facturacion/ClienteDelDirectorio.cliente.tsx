"use client";

import { useEffect, useState } from "react";
import {
  errorDeCodigo,
  type ErrorPublico,
  type Respuesta,
} from "../../../../../src/capacidades/experiencia/respuesta";
import { Campo } from "../../componentes/Campo";
import { Selector } from "../../componentes/Selector";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import { Pila } from "../../primitivas/Pila";

export type ClienteDelDirectorio = Readonly<{
  id: string;
  nombre: string;
  documento: string | null;
}>;

export type BuscarClientesDelDirectorio = (
  escrito: string,
) => Promise<Respuesta<readonly ClienteDelDirectorio[]>>;

export const nombreConDocumento = (c: ClienteDelDirectorio): string =>
  c.documento === null ? c.nombre : `${c.nombre} · ${c.documento}`;

const ESPERA_DE_LA_BUSQUEDA_EN_MS = 250;

/** El cliente del directorio de una factura a cuenta corriente: se busca y se elige de una lista vertical. Nunca queda uno elegido de antemano; el servidor vuelve a comprobarlo al emitir. */
export function ElegirClienteDelDirectorio({
  buscar,
  elegido,
  alElegir,
  textos,
}: Readonly<{
  buscar: BuscarClientesDelDirectorio;
  elegido: ClienteDelDirectorio | null;
  alElegir: (cliente: ClienteDelDirectorio | null) => void;
  textos: Readonly<{ cliente: string; cuenta: string; sinElegir: string }>;
}>) {
  const [escrito, setEscrito] = useState("");
  const [encontrados, setEncontrados] = useState<readonly ClienteDelDirectorio[]>([]);
  const [error, setError] = useState<ErrorPublico | null>(null);

  useEffect(() => {
    let vigente = true;
    const mostrar = (clientes: readonly ClienteDelDirectorio[], falla: ErrorPublico | null) => {
      if (!vigente) return;
      setEncontrados(clientes);
      setError(falla);
    };
    const espera = setTimeout(() => {
      if (escrito.trim() === "") {
        mostrar([], null);
        return;
      }
      void buscar(escrito)
        .then((r) => {
          mostrar(r.ok ? r.dato : [], r.ok ? null : r.error);
        })
        // Sin red la acción no responde: se dice con el aviso de siempre, sin dejar resultados viejos.
        .catch(() => {
          mostrar([], errorDeCodigo("NO_DISPONIBLE"));
        });
    }, ESPERA_DE_LA_BUSQUEDA_EN_MS);
    return () => {
      vigente = false;
      clearTimeout(espera);
    };
  }, [buscar, escrito]);

  const visibles =
    elegido === null || encontrados.some((c) => c.id === elegido.id)
      ? encontrados
      : [elegido, ...encontrados];
  return (
    <Pila separacion={2}>
      <Campo
        dato="busqueda-de-cliente-de-la-factura-a-mano"
        etiqueta={textos.cliente}
        autoComplete="off"
        valor={escrito}
        alCambiar={setEscrito}
      />
      {error === null ? null : <ErrorDeRespuesta error={error} />}
      {visibles.length === 0 ? null : (
        <Selector
          dato="cliente-de-la-factura-a-mano"
          etiqueta={textos.cuenta}
          textoDeElegir={textos.sinElegir}
          valor={elegido?.id ?? ""}
          alCambiar={(id) => {
            alElegir(visibles.find((c) => c.id === id) ?? null);
          }}
          opciones={visibles.map((c) => ({ valor: c.id, etiqueta: nombreConDocumento(c) }))}
        />
      )}
    </Pila>
  );
}
