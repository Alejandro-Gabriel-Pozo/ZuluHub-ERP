"use client";

import { useEffect, useState } from "react";
import { Boton } from "../../componentes/Boton.cliente";
import { Campo } from "../../componentes/Campo";
import { Casilla } from "../../componentes/Casilla";
import { Selector } from "../../componentes/Selector";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import { formatearImporte } from "../../patrones/formato-fiscal";
import { Superposicion } from "../../patrones/Superposicion";
import { Pila } from "../../primitivas/Pila";
import { Texto } from "../../primitivas/Texto";
import { numeroImpreso } from "./modelo-de-comprobantes-cargados";
import {
  elegidoDe,
  MAXIMO_DE_COBROS,
  medioDelCobro,
  sumar,
  tituloDelCobro,
  type BuscarCobros,
  type CobroElegido,
  type FiltroDelSelector,
  type ResultadoDeCobros,
} from "./modelo-de-cobros";
import type { TextosDeCobros } from "./textos-de-cobros";

export type PropsDeSelectorDeCobros = Readonly<{
  buscar: BuscarCobros;
  /** Los que ya estaban elegidos al abrir. */
  elegidos: readonly CobroElegido[];
  /** Los que no se ofrecen (ya vinculados a la factura que se mira). */
  ocultar?: ReadonlySet<string>;
  /** Al corregir: los cobros de esa factura figuran como suyos y se pueden elegir. */
  propioDe?: string | null;
  textos: TextosDeCobros;
  alCerrar: () => void;
  alVincular: (elegidos: readonly CobroElegido[]) => void;
  /** Mientras se manda el vínculo no se cierra ni se vuelve a mandar. */
  enviando?: boolean;
  /** El rechazo del servidor al vincular, si lo hubo. */
  rechazo?: ResultadoDeCobros["error"];
}>;

const ESPERA_DE_LA_BUSQUEDA_EN_MS = 250;
const SIN_FILTRO: FiltroDelSelector = { tipo: "", desde: "", hasta: "", buscar: "" };
const SIN_PAGINA: ResultadoDeCobros & Readonly<{ de: string }> = {
  error: null,
  cobros: [],
  siguiente: null,
  de: "",
};

/**
 * La hoja «Cobros para vincular» (CVC-3; maqueta v14): los cobros de caja de la sucursal, con filtros por tipo, fechas y número o importe; se marcan de 1 a 50 y «Vincular» los entrega. Un cobro que ya está en
 * otra factura se ve apagado con su número. Solo lee: quién puede y cuánto alcanza lo decide el servidor al vincular. Se dibuja fuera de cualquier formulario (sus campos no viajan con él).
 */
export function SelectorDeCobros({
  buscar,
  elegidos,
  ocultar,
  propioDe = null,
  textos,
  alCerrar,
  alVincular,
  enviando = false,
  rechazo = null,
}: PropsDeSelectorDeCobros) {
  const [filtro, setFiltro] = useState(SIN_FILTRO);
  const [pagina, setPagina] = useState(SIN_PAGINA);
  const [pidiendoMas, setPidiendoMas] = useState(false);
  const [marcados, setMarcados] = useState<ReadonlyMap<string, CobroElegido>>(
    () => new Map(elegidos.map((c) => [c.cobroId, c])),
  );
  const clave = JSON.stringify(filtro);
  // Ante un rechazo al vincular se desmarca todo: uno anulado o devuelto ya no está en la lista y no habría cómo sacarlo. Se vuelve a marcar sobre lo que se ve ahora.
  const [rechazoVisto, setRechazoVisto] = useState(rechazo);
  if (rechazo !== rechazoVisto) {
    setRechazoVisto(rechazo);
    if (rechazo !== null) setMarcados(new Map());
  }

  // Una respuesta de un filtro anterior no pisa a la del que se está mirando.
  useEffect(() => {
    let vigente = true;
    const espera = setTimeout(() => {
      void buscar(filtro, null).then((r) => {
        if (!vigente) return;
        setPagina({ ...r, de: JSON.stringify(filtro) });
        // Uno marcado que otra factura se llevó mientras tanto se desmarca: apagado no se podría sacar.
        const tomados = r.cobros.filter(
          (c) => c.vinculadoA !== null && c.vinculadoA.comprobanteId !== propioDe,
        );
        if (tomados.length === 0) return;
        setMarcados((actuales) => {
          const nuevos = new Map(actuales);
          for (const c of tomados) nuevos.delete(c.cobroId);
          return nuevos;
        });
      });
    }, ESPERA_DE_LA_BUSQUEDA_EN_MS);
    return () => {
      vigente = false;
      clearTimeout(espera);
    };
  }, [buscar, filtro, rechazo, propioDe]);

  const alDia = pagina.de === clave;
  const verMas = () => {
    if (pidiendoMas || pagina.siguiente === null) return;
    setPidiendoMas(true);
    void buscar(filtro, pagina.siguiente).then((r) => {
      setPidiendoMas(false);
      setPagina((actual) =>
        actual.de !== clave ? actual : { ...r, cobros: [...actual.cobros, ...r.cobros], de: clave },
      );
    });
  };
  const cambiar = (cambio: Partial<FiltroDelSelector>) => {
    setFiltro((actual) => ({ ...actual, ...cambio }));
  };
  const visibles = pagina.cobros.filter((c) => !(ocultar?.has(c.cobroId) ?? false));
  const elegidosAhora = [...marcados.values()];

  return (
    <Superposicion
      abierta
      titulo={textos.paraVincular}
      proposito="detalle"
      alCerrar={alCerrar}
      cerrable={!enviando}
      etiquetaDeCerrar={textos.cerrar}
    >
      <Pila separacion={3}>
        <Campo
          dato="busqueda-del-selector-de-cobros"
          etiqueta={textos.buscar}
          autoComplete="off"
          valor={filtro.buscar}
          alCambiar={(v) => {
            cambiar({ buscar: v });
          }}
        />
        <Selector
          dato="tipo-de-cobro-del-selector"
          etiqueta={textos.tipo}
          valor={filtro.tipo}
          alCambiar={(v) => {
            cambiar({ tipo: v });
          }}
          opciones={[
            { valor: "", etiqueta: textos.todos },
            { valor: "INGRESO_DE_DINERO", etiqueta: textos.ingresoDeDinero },
            { valor: "TICKET", etiqueta: textos.ticket },
          ]}
        />
        <Campo
          dato="desde-del-selector-de-cobros"
          etiqueta={textos.desde}
          tipo="date"
          valor={filtro.desde}
          alCambiar={(v) => {
            cambiar({ desde: v });
          }}
        />
        <Campo
          dato="hasta-del-selector-de-cobros"
          etiqueta={textos.hasta}
          tipo="date"
          valor={filtro.hasta}
          alCambiar={(v) => {
            cambiar({ hasta: v });
          }}
        />
        {pagina.error === null ? null : <ErrorDeRespuesta error={pagina.error} />}
        {visibles.map((c) => {
          const otra =
            c.vinculadoA !== null && c.vinculadoA.comprobanteId !== propioDe ? c.vinculadoA : null;
          const marcado = marcados.has(c.cobroId);
          const medio = medioDelCobro(c);
          return (
            <Pila key={c.cobroId} separacion={1}>
              <Casilla
                dato="cobro-para-vincular"
                etiqueta={`${tituloDelCobro(c, textos)} · ${formatearImporte(c.importe)}`}
                marcada={marcado}
                apagada={
                  enviando ||
                  otra !== null ||
                  (!marcado && elegidosAhora.length >= MAXIMO_DE_COBROS)
                }
                alCambiar={(marcar) => {
                  setMarcados((actuales) => {
                    const nuevos = new Map(actuales);
                    if (marcar) nuevos.set(c.cobroId, elegidoDe(c));
                    else nuevos.delete(c.cobroId);
                    return nuevos;
                  });
                }}
              />
              {medio === null ? null : <Texto>{medio}</Texto>}
              {otra === null ? null : (
                <Texto>
                  {textos.yaEstaEn.replace(
                    "{numero}",
                    numeroImpreso(otra.puntoNumero, otra.numero),
                  )}
                </Texto>
              )}
            </Pila>
          );
        })}
        {alDia && pagina.error === null && visibles.length === 0 && pagina.siguiente === null ? (
          <Texto>{textos.vacio}</Texto>
        ) : null}
        {alDia && pagina.siguiente !== null ? (
          <Boton variante="secundaria" deshabilitado={pidiendoMas} alTocar={verMas}>
            {textos.paginaSiguiente}
          </Boton>
        ) : null}
        <Texto>{`${textos.seleccionado}: ${formatearImporte(sumar(elegidosAhora.map((c) => c.importe)))}`}</Texto>
        {rechazo === null ? null : <ErrorDeRespuesta error={rechazo} />}
        <Boton
          deshabilitado={enviando || (elegidosAhora.length === 0 && elegidos.length === 0)}
          alTocar={() => {
            alVincular(elegidosAhora);
          }}
        >
          {textos.vincular}
        </Boton>
      </Pila>
    </Superposicion>
  );
}
