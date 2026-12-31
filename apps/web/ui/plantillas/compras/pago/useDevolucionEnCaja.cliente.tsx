"use client";

import { useState } from "react";
import { Selector } from "../../../componentes/Selector";
import type { ResultadoDeHoja } from "../../../patrones/HojaDeAccionConMotivo.cliente";
import { ErrorDeRespuesta } from "../../../patrones/ErrorDeRespuesta";
import { formatearImporteSinCortes } from "../../../patrones/formato-fiscal";
import { Pila } from "../../../primitivas/Pila";
import { Texto } from "../../../primitivas/Texto";
import type { RechazoDeAnular } from "./devolucion";

export type TextosDeDevolucion = Readonly<{
  devolverElegirCaja: string;
  devolverSinCajas: string;
  devolverOtraCaja: string;
  cajaDondeEntra: string;
  sinElegir: string;
}>;

const conDevolucion = (r: ResultadoDeHoja): RechazoDeAnular | null => {
  if (r.estado !== "ERROR") return null;
  const rechazo: RechazoDeAnular = r;
  return rechazo.devolucion === undefined ? null : rechazo;
};

/**
 * La elección de la caja donde entra el efectivo al anular un pago con su caja ya cerrada (A-116). La elección vale solo para el rechazo que la ofreció: con un rechazo nuevo (la caja elegida cerró) hay que volver
 * a elegir; el motivo lo conserva la hoja. Sin elegir, «Anular» queda apagado. Devuelve lo que la hoja pone en lugar del error y si falta elegir.
 */
export function useDevolucionEnCaja(textos: TextosDeDevolucion) {
  const [eleccion, setEleccion] = useState<Readonly<{ de: object; cajaId: string }> | null>(null);
  const elegida = (r: ResultadoDeHoja): string => (eleccion?.de === r ? eleccion.cajaId : "");
  return {
    incompleto: (r: ResultadoDeHoja): boolean => {
      const rechazo = conDevolucion(r);
      // Sin cajas no se apaga: tocar «Anular» de nuevo vuelve a mirar si ya abrieron una.
      return (rechazo?.devolucion?.cajas.length ?? 0) > 0 && elegida(r) === "";
    },
    enLugarDelError: (r: ResultadoDeHoja) => {
      const rechazo = conDevolucion(r);
      const d = rechazo?.devolucion;
      if (rechazo === null || d === undefined) return undefined;
      // UNA sola indicación. Que la caja elegida ya no sirva se dice con palabras de anular; otro rechazo (permiso, módulo) sale tal cual.
      const otroRechazo =
        !d.laElegidaNoSirve && rechazo.error.codigo !== "COMPRAS_ANULAR_CON_CAJA_CERRADA";
      const texto = d.laElegidaNoSirve ? textos.devolverOtraCaja : textos.devolverElegirCaja;
      return (
        <Pila separacion={2}>
          {otroRechazo ? <ErrorDeRespuesta error={rechazo.error} /> : null}
          <div role="alert">
            <Texto>
              {d.cajas.length === 0
                ? textos.devolverSinCajas.replace("{sucursal}", () => d.sucursal)
                : texto.replace("{importe}", () => formatearImporteSinCortes(d.efectivo))}
            </Texto>
          </div>
          {d.cajas.length === 0 ? null : (
            <Selector
              dato="caja-donde-entra-la-anulacion"
              etiqueta={textos.cajaDondeEntra}
              nombre="devolverEnCajaId"
              valor={elegida(r)}
              alCambiar={(cajaId) => {
                setEleccion({ de: r, cajaId });
              }}
              textoDeElegir={textos.sinElegir}
              opciones={d.cajas.map((c) => ({ valor: c.cajaId, etiqueta: c.nombre }))}
            />
          )}
        </Pila>
      );
    },
  };
}
