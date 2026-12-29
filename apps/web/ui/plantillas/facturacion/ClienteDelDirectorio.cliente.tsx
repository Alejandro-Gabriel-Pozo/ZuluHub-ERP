"use client";

import { useEffect, useState } from "react";
import type { ErrorPublico, Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import { Boton } from "../../componentes/Boton.cliente";
import { Campo } from "../../componentes/Campo";
import { OpcionesExcluyentes } from "../../componentes/OpcionesExcluyentes";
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

const ESPERA_DE_LA_BUSQUEDA_EN_MS = 250;

/** El cliente del directorio de una factura a cuenta corriente: se busca, se elige o se quita. Nunca queda uno elegido de antemano; el servidor vuelve a comprobarlo al emitir. */
export function ElegirClienteDelDirectorio({
  buscar,
  elegido,
  alElegir,
  textos,
}: Readonly<{
  buscar: BuscarClientesDelDirectorio;
  elegido: ClienteDelDirectorio | null;
  alElegir: (cliente: ClienteDelDirectorio | null) => void;
  textos: Readonly<{ cliente: string; quitar: string }>;
}>) {
  const [escrito, setEscrito] = useState("");
  const [encontrados, setEncontrados] = useState<readonly ClienteDelDirectorio[]>([]);
  const [error, setError] = useState<ErrorPublico | null>(null);

  useEffect(() => {
    let vigente = true;
    const espera = setTimeout(() => {
      if (escrito.trim() === "") {
        setEncontrados([]);
        setError(null);
        return;
      }
      void buscar(escrito).then((r) => {
        if (!vigente) return;
        setEncontrados(r.ok ? r.dato : []);
        setError(r.ok ? null : r.error);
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
        <OpcionesExcluyentes
          dato="cliente-de-la-factura-a-mano"
          nombre="cliente-de-la-factura"
          valor={elegido?.id ?? ""}
          alCambiar={(id) => {
            const cliente = visibles.find((c) => c.id === id);
            if (cliente !== undefined) alElegir(cliente);
          }}
          opciones={visibles.map((c) => ({
            valor: c.id,
            etiqueta: c.documento === null ? c.nombre : `${c.nombre} · ${c.documento}`,
          }))}
        />
      )}
      {elegido === null ? null : (
        <Boton
          variante="secundaria"
          alTocar={() => {
            alElegir(null);
          }}
        >
          {textos.quitar}
        </Boton>
      )}
    </Pila>
  );
}
