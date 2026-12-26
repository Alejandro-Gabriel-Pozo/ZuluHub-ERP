"use client";

import { CampoImporte } from "../../../componentes/CampoImporte";
import { Casilla } from "../../../componentes/Casilla";
import { formatearImporte } from "../../../patrones/formato-fiscal";
import { Pila } from "../../../primitivas/Pila";
import type { FacturaAbiertaParaElegir } from "./modelo-de-cuenta";
import type { TextosDeCuenta } from "./textos-de-cuenta";

/** «Elegir facturas»: cuáles paga este pago a cuenta y cuánto a cada una. Al marcar una se propone lo pendiente. */
export function FacturasAElegir({
  facturas,
  elegidas,
  cambiar,
  textos,
}: Readonly<{
  facturas: readonly FacturaAbiertaParaElegir[];
  elegidas: Readonly<Record<string, Readonly<{ elegida: boolean; importe: string }>>>;
  cambiar: (id: string, cambio: Partial<{ elegida: boolean; importe: string }>) => void;
  textos: TextosDeCuenta;
}>) {
  return facturas.map((f) => {
    const fila = elegidas[f.comprobanteId];
    return (
      <Pila key={f.comprobanteId} separacion={2}>
        <Casilla
          dato="factura-elegida-del-pago-a-cuenta"
          etiqueta={`${f.nombre} · ${formatearImporte(f.pendiente)}${f.vence === null ? "" : ` · ${textos.vence} ${f.vence}`}`}
          marcada={fila?.elegida ?? false}
          alCambiar={(marcada) => {
            cambiar(f.comprobanteId, {
              elegida: marcada,
              ...(marcada && (fila?.importe ?? "") === "" ? { importe: f.pendiente } : {}),
            });
          }}
        />
        {fila?.elegida === true ? (
          <CampoImporte
            dato="importe-de-factura-del-pago-a-cuenta"
            etiqueta={`${textos.importe} · ${f.nombre}`}
            nombre={`factura:${f.comprobanteId}`}
            valor={fila.importe}
            alCambiar={(importe) => {
              cambiar(f.comprobanteId, { importe });
            }}
          />
        ) : null}
      </Pila>
    );
  });
}
