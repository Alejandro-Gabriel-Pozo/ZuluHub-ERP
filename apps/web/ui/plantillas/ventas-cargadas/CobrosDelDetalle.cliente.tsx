"use client";

import { useState, useTransition } from "react";
import { Boton } from "../../componentes/Boton.cliente";
import { Campo } from "../../componentes/Campo";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import { formatearImporte } from "../../patrones/formato-fiscal";
import { Pila } from "../../primitivas/Pila";
import estilos from "./ComprobantesCargados.module.css";
import { SelectorDeCobros } from "./SelectorDeCobros.cliente";
import {
  centavos,
  loQueFalta,
  medioDelCobro,
  repartir,
  sumar,
  tituloDelCobro,
  type BuscarCobros,
  type CobroElegido,
  type Cubierto,
  type ResultadoDeVinculo,
} from "./modelo-de-cobros";
import type { TextosDeCobros } from "./textos-de-cobros";

type CobroDelDetalle = Omit<CobroElegido, "tope"> &
  Readonly<{ importeCubierto: string; disponible: string | null }>;

export type PropsDeCobrosDelDetalle = Readonly<{
  cobros: readonly CobroDelDetalle[];
  /** El total de la factura, texto decimal. */
  total: string;
  textos: TextosDeCobros;
  /** `null`: no se ofrece «Elegir cobros» (sin permiso, no está registrada o está en la cuenta corriente). */
  vinculo: Readonly<{
    buscar: BuscarCobros;
    vincular: (cobros: readonly Cubierto[]) => Promise<ResultadoDeVinculo>;
  }> | null;
  /** `null`: sin permiso para desvincular. */
  desvincular: ((cobroId: string, motivo: string) => Promise<ResultadoDeVinculo>) | null;
  /** El medio de la factura sale de sus cobros: no puede quedarse sin el último. */
  medioDerivado: boolean;
  /** La factura se puede corregir desde la pantalla (así se cambia el único cobro). */
  corregible: boolean;
  /** Una factura registrada sin ningún cobro se marca. */
  marcarSinCobro: boolean;
}>;

/**
 * «Cobros vinculados» en el detalle (CVC-3): cada cobro con lo que cubre, la suma y la diferencia contra el total; «Elegir cobros» vincula en el momento y «Desvincular» pide el motivo (queda quién, cuándo y
 * por qué; no se borra). El último cobro de un comprobante cuyo medio sale de ellos no se desvincula: la factura se corrige; lo que no se puede corregir, se anula y se carga de nuevo. Mientras envía no se vuelve a mandar; repetir el pedido no duplica
 * (lo resuelve el servidor). Mostrar no es autorizar: el servidor valida todo.
 */
export function CobrosDelDetalle({
  cobros,
  total,
  textos,
  vinculo,
  desvincular,
  medioDerivado,
  corregible,
  marcarSinCobro,
}: PropsDeCobrosDelDetalle) {
  const [eligiendo, setEligiendo] = useState(false);
  const [quitando, setQuitando] = useState<string | null>(null);
  const [motivo, setMotivo] = useState("");
  const [rechazoDelVinculo, setRechazoDelVinculo] = useState<ResultadoDeVinculo["error"]>(null);
  const [rechazo, setRechazo] = useState<ResultadoDeVinculo["error"]>(null);
  const [enviando, empezar] = useTransition();

  const suma = sumar(cobros.map((c) => c.importeCubierto));
  const falta = loQueFalta(total, suma);
  const esElUnico = medioDerivado && cobros.length === 1;
  const seOfreceElegir = vinculo !== null && centavos(falta) > 0n;
  // Si el rechazo quitó el botón con el que se mandó (se perdió el permiso), el aviso queda igual a la vista y no parece hecho.
  const avisoSinHoja = eligiendo && vinculo !== null ? null : rechazoDelVinculo;
  const enElRenglon = desvincular !== null && cobros.some((c) => c.cobroId === quitando);
  const avisoSinRenglon = enElRenglon ? null : rechazo;

  const vincular = (elegidos: readonly CobroElegido[]) => {
    if (vinculo === null || enviando) return;
    const { cubiertos } = repartir(falta, elegidos);
    if (cubiertos.length === 0) return;
    empezar(async () => {
      const r = await vinculo.vincular(cubiertos);
      setRechazoDelVinculo(r.error);
      if (r.error === null) setEligiendo(false);
    });
  };
  const quitar = (cobroId: string) => {
    if (desvincular === null || enviando || motivo.trim() === "") return;
    empezar(async () => {
      const r = await desvincular(cobroId, motivo);
      setRechazo(r.error);
      if (r.error === null) {
        setQuitando(null);
        setMotivo("");
      }
    });
  };

  const sinAvisos = avisoSinHoja === null && avisoSinRenglon === null;
  if (cobros.length === 0 && !seOfreceElegir && !marcarSinCobro && sinAvisos) return null;
  return (
    <Pila separacion={2}>
      <h2>{textos.vinculados}</h2>
      {cobros.length === 0 ? (
        marcarSinCobro ? (
          <p className={estilos["suave"]}>{textos.sinCobroVinculado}</p>
        ) : null
      ) : (
        <>
          <ul className={estilos["renglones"]}>
            {cobros.map((c) => {
              const medio = medioDelCobro(c);
              return (
                <li key={c.cobroId}>
                  <Pila separacion={1}>
                    <div className={estilos["renglon"]}>
                      <span>{tituloDelCobro(c, textos)}</span>
                      <span className={estilos["importe"]}>
                        {formatearImporte(c.importeCubierto)}
                      </span>
                    </div>
                    {medio === null ? null : <span className={estilos["suave"]}>{medio}</span>}
                    {desvincular === null || esElUnico ? null : quitando === c.cobroId ? (
                      <Pila separacion={2}>
                        <Campo
                          dato="motivo-de-la-desvinculacion-de-un-cobro"
                          etiqueta={textos.motivo}
                          autoComplete="off"
                          valor={motivo}
                          alCambiar={setMotivo}
                          deshabilitado={enviando}
                        />
                        {rechazo === null ? null : <ErrorDeRespuesta error={rechazo} />}
                        <Boton
                          variante="peligro"
                          deshabilitado={enviando || motivo.trim() === ""}
                          alTocar={() => {
                            quitar(c.cobroId);
                          }}
                        >
                          {textos.desvincular}
                        </Boton>
                      </Pila>
                    ) : (
                      <Boton
                        variante="secundaria"
                        deshabilitado={enviando}
                        alTocar={() => {
                          setQuitando(c.cobroId);
                          setMotivo("");
                          setRechazo(null);
                        }}
                      >
                        {textos.desvincular}
                      </Boton>
                    )}
                  </Pila>
                </li>
              );
            })}
          </ul>
          <p>{`${textos.suma}: ${formatearImporte(suma)}`}</p>
          {centavos(falta) === 0n ? null : (
            <p>{`${textos.diferencia}: ${formatearImporte(falta)}`}</p>
          )}
          {desvincular !== null && esElUnico ? (
            <p className={estilos["suave"]}>
              {corregible ? textos.unicoCobro : textos.unicoCobroSinCorregir}
            </p>
          ) : null}
        </>
      )}
      {avisoSinHoja === null ? null : <ErrorDeRespuesta error={avisoSinHoja} />}
      {avisoSinRenglon === null ? null : <ErrorDeRespuesta error={avisoSinRenglon} />}
      {seOfreceElegir ? (
        <Boton
          variante="secundaria"
          alTocar={() => {
            setRechazoDelVinculo(null);
            setEligiendo(true);
          }}
        >
          {textos.elegir}
        </Boton>
      ) : null}
      {eligiendo && vinculo !== null ? (
        <SelectorDeCobros
          buscar={vinculo.buscar}
          elegidos={[]}
          ocultar={new Set(cobros.map((c) => c.cobroId))}
          textos={textos}
          enviando={enviando}
          rechazo={rechazoDelVinculo}
          alCerrar={() => {
            setEligiendo(false);
          }}
          alVincular={vincular}
        />
      ) : null}
    </Pila>
  );
}
