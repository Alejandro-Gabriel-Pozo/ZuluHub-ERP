"use client";

import { useEffect, useState } from "react";
import { Boton } from "../../componentes/Boton.cliente";
import { Campo } from "../../componentes/Campo";
import { Casilla } from "../../componentes/Casilla";
import { OpcionesExcluyentes } from "../../componentes/OpcionesExcluyentes";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import { formatearImporte } from "../../patrones/formato-fiscal";
import { Pila } from "../../primitivas/Pila";
import { Texto } from "../../primitivas/Texto";
import {
  loQueSeSuma,
  type ClienteParaElegir,
  type ResultadoDeClientes,
  type ResultadoDeTickets,
} from "./modelo-de-cliente-y-tickets";

export type TextosDeClienteYTickets = Readonly<{
  cliente: string;
  quitar: string;
  titulo: string;
  incluye: string;
  deudaNueva: string;
  /** Con los marcadores `{numero}`, `{fecha}` y `{importe}`. */
  ticket: string;
  /** Con el marcador `{importe}`. */
  seSuma: string;
}>;

export type PropsDeClienteYTickets = Readonly<{
  /** `buscarClientesAccion`: los clientes con cuenta habilitada; solo lee. */
  buscarClientes: (escrito: string) => Promise<ResultadoDeClientes>;
  /** `buscarTicketsAccion` con la sucursal (y el comprobante que se corrige) ya ligados; solo lee. */
  buscarTickets: (clienteId: string, fecha: string) => Promise<ResultadoDeTickets>;
  elegido: ClienteParaElegir | null;
  alElegir: (cliente: ClienteParaElegir | null) => void;
  fecha: string;
  /** El total del comprobante, texto decimal (`""` si todavía no se puede calcular). */
  total: string;
  /** Solo una factura puede incluir tickets (una nota no). */
  conTickets: boolean;
  textos: TextosDeClienteYTickets;
}>;

const ESPERA_DE_LA_BUSQUEDA_EN_MS = 250;
/** El texto del catálogo ya trae el «$»: acá solo las cifras. */
const sinSigno = (importe: string): string => formatearImporte(importe).replace("$ ", "");
const SIN_CLIENTES: ResultadoDeClientes = { error: null, clientes: [] };
const SIN_TICKETS: ResultadoDeTickets & Readonly<{ de: string }> = {
  error: null,
  tickets: [],
  de: "",
};

/**
 * El campo «Cliente» de una carga «Pendiente de cobro» y, si ese cliente tiene tickets sin facturar, la pregunta: la factura los incluye o es deuda nueva. Viaja `cliente`, `eleccionDeTickets` y un `ticket`
 * por cada incluido. Nada viene elegido de antemano: el servidor exige la respuesta y vuelve a comprobarlo todo.
 */
export function ClienteYTickets({
  buscarClientes,
  buscarTickets,
  elegido,
  alElegir,
  fecha,
  total,
  conTickets,
  textos,
}: PropsDeClienteYTickets) {
  const [escrito, setEscrito] = useState("");
  const [busqueda, setBusqueda] = useState(SIN_CLIENTES);
  const [respuesta, setRespuesta] = useState(SIN_TICKETS);
  const [eleccion, setEleccion] = useState("");
  const [incluidos, setIncluidos] = useState<ReadonlySet<string>>(new Set());

  useEffect(() => {
    let vigente = true;
    const espera = setTimeout(() => {
      void buscarClientes(escrito).then((r) => {
        if (vigente) setBusqueda(r);
      });
    }, ESPERA_DE_LA_BUSQUEDA_EN_MS);
    return () => {
      vigente = false;
      clearTimeout(espera);
    };
  }, [buscarClientes, escrito]);

  // Los tickets son de ese cliente y esa fecha: una respuesta de otro pedido no se muestra.
  const pedido = conTickets && elegido !== null ? `${elegido.id}|${fecha}` : "";
  useEffect(() => {
    if (pedido === "") return;
    let vigente = true;
    const [clienteId = "", delDia = ""] = pedido.split("|");
    void buscarTickets(clienteId, delDia).then((r) => {
      if (!vigente) return;
      setRespuesta({ ...r, de: pedido });
      setEleccion("");
      setIncluidos(new Set());
    });
    return () => {
      vigente = false;
    };
  }, [buscarTickets, pedido]);

  const tickets = respuesta.de === pedido && pedido !== "" ? respuesta.tickets : [];
  const elegidos = eleccion === "INCLUYE" ? tickets.filter((t) => incluidos.has(t.id)) : [];
  const seSuma = loQueSeSuma(total, elegidos);
  const visibles =
    elegido === null || busqueda.clientes.some((c) => c.id === elegido.id)
      ? busqueda.clientes
      : [elegido, ...busqueda.clientes];
  return (
    <Pila separacion={2}>
      <Campo
        dato="busqueda-de-cliente-de-la-carga-de-comprobante"
        etiqueta={textos.cliente}
        autoComplete="off"
        valor={escrito}
        alCambiar={setEscrito}
      />
      {busqueda.error === null ? null : <ErrorDeRespuesta error={busqueda.error} />}
      <input type="hidden" name="cliente" value={elegido?.id ?? ""} />
      {visibles.length === 0 ? null : (
        <OpcionesExcluyentes
          dato="cliente-de-la-carga-de-comprobante"
          nombre="cliente-elegido"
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
      {respuesta.de === pedido && respuesta.error !== null ? (
        <ErrorDeRespuesta error={respuesta.error} />
      ) : null}
      {tickets.length === 0 ? null : (
        <Pila separacion={2}>
          <Texto como="h3">{textos.titulo}</Texto>
          <OpcionesExcluyentes
            dato="eleccion-de-tickets-de-la-factura"
            nombre="eleccionDeTickets"
            valor={eleccion}
            alCambiar={setEleccion}
            opciones={[
              { valor: "INCLUYE", etiqueta: textos.incluye },
              { valor: "DEUDA_NUEVA", etiqueta: textos.deudaNueva },
            ]}
          />
          {tickets.map((t) => {
            const etiqueta = textos.ticket
              .replace("{numero}", String(t.numero))
              .replace("{fecha}", t.fecha.split("-").reverse().join("/"))
              .replace("{importe}", sinSigno(t.importe));
            return eleccion === "INCLUYE" ? (
              <Casilla
                key={t.id}
                dato="ticket-incluido-en-la-factura"
                etiqueta={etiqueta}
                nombre="ticket"
                valor={t.id}
                marcada={incluidos.has(t.id)}
                alCambiar={(marcada) => {
                  setIncluidos((antes) => {
                    const ahora = new Set(antes);
                    if (marcada) ahora.add(t.id);
                    else ahora.delete(t.id);
                    return ahora;
                  });
                }}
              />
            ) : (
              <Texto key={t.id}>{etiqueta}</Texto>
            );
          })}
          {eleccion === "" || seSuma === null ? null : (
            <Texto>{textos.seSuma.replace("{importe}", sinSigno(seSuma))}</Texto>
          )}
        </Pila>
      )}
    </Pila>
  );
}
