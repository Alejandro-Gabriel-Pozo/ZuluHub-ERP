"use client";

import { Boton } from "../../componentes/Boton.cliente";
import { formatearImporte } from "../../patrones/formato-fiscal";
import { Pila } from "../../primitivas/Pila";
import { Texto } from "../../primitivas/Texto";
import {
  medioDeLosCobros,
  medioDelCobro,
  tituloDelCobro,
  type CobroElegido,
  type Reparto,
} from "./modelo-de-cobros";
import type { TextosDeCobros } from "./textos-de-cobros";

export type PropsDeCobrosDelFormulario = Readonly<{
  elegidos: readonly CobroElegido[];
  alElegir: (elegidos: readonly CobroElegido[]) => void;
  /** Abre la hoja: la dibuja quien usa esta sección, FUERA del formulario (un Enter en su buscador no puede mandar «Guardar»). */
  alPedirElegir: () => void;
  /** Cuánto cubre cada uno con el total de ahora; `null` mientras no se pueda calcular el total. */
  reparto: Reparto | null;
  total: string;
  /** Si sin cobros hay que elegir el medio a mano (al corregir sin cobros previos se conserva el que tenía). */
  seElijeElMedio: boolean;
  textos: TextosDeCobros;
}>;

/**
 * «Cobros de esta factura» en la carga y la corrección (CVC-3; maqueta v14): los cobros elegidos con lo que cubre cada uno, el medio que sale de ellos y la diferencia contra la caja (informa, no bloquea).
 * Sin cobros dice que se elija el medio. Solo arma el pedido: el comprobante y los vínculos entran juntos al guardar.
 */
export function CobrosDelFormulario({
  elegidos,
  alElegir,
  alPedirElegir,
  reparto,
  total,
  seElijeElMedio,
  textos,
}: PropsDeCobrosDelFormulario) {
  return (
    <Pila separacion={2}>
      <Texto>{textos.titulo}</Texto>
      {elegidos.length === 0 && seElijeElMedio ? <Texto>{textos.sinCobros}</Texto> : null}
      {elegidos.map((c) => {
        const medio = medioDelCobro(c);
        const cubre = reparto?.porCobro.get(c.cobroId);
        return (
          <Pila key={c.cobroId} separacion={1}>
            <Texto>{`${tituloDelCobro(c, textos)} · ${formatearImporte(cubre ?? c.importe)}`}</Texto>
            {medio === null ? null : <Texto>{medio}</Texto>}
            <Boton
              variante="secundaria"
              alTocar={() => {
                alElegir(elegidos.filter((e) => e.cobroId !== c.cobroId));
              }}
            >
              {textos.quitar}
            </Boton>
          </Pila>
        );
      })}
      <Boton variante="secundaria" alTocar={alPedirElegir}>
        {textos.elegir}
      </Boton>
      {elegidos.length === 0 ? null : (
        <>
          <Texto>{`${textos.medioDePago}: ${medioDeLosCobros(elegidos)}`}</Texto>
          <Texto>{textos.medioDerivado}</Texto>
          {reparto === null ? null : (
            <Pila separacion={1}>
              <Texto>{textos.diferenciaContraLaCaja}</Texto>
              <Texto>{`${textos.totalDeLaFactura} ${formatearImporte(total)} · ${textos.vinculados} ${formatearImporte(reparto.suma)} · ${textos.diferencia} ${formatearImporte(reparto.diferencia)}`}</Texto>
            </Pila>
          )}
        </>
      )}
    </Pila>
  );
}
