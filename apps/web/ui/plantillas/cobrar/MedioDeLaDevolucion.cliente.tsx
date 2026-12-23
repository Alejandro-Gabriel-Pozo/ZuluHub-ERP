"use client";

import { Selector } from "../../componentes/Selector";
import {
  nombreDelMedioParaDevolver,
  type MedioParaDevolver,
} from "../tickets-del-dia/modelo-de-devolver";
import { type TextosDeCobrar } from "./textos-de-cobrar";

export type Destino = Readonly<{ medioId: string; cuentaId: string }>;

/**
 * El medio por el que se devuelve una línea al anular (DEC-VEN-120): viene propuesto el del cobro. Si el medio del cobro ya no está entre los activos se ofrece igual, con el rótulo de la línea,
 * y el servidor decide. Al cambiar de medio la cuenta se vuelve a elegir.
 */
export function MedioDeLaDevolucion({
  destino,
  medios,
  medioDelCobro,
  rotuloDelCobro,
  textos,
  deshabilitado,
  alCambiar,
}: Readonly<{
  destino: Destino;
  medios: readonly MedioParaDevolver[];
  medioDelCobro: string;
  rotuloDelCobro: string;
  textos: TextosDeCobrar;
  deshabilitado: boolean;
  alCambiar: (destino: Destino) => void;
}>) {
  const medio = medios.find((m) => m.medioDePagoId === destino.medioId);
  const opciones = medios.map((m) => ({
    valor: m.medioDePagoId,
    etiqueta: nombreDelMedioParaDevolver(m),
  }));
  if (!medios.some((m) => m.medioDePagoId === medioDelCobro)) {
    opciones.unshift({ valor: medioDelCobro, etiqueta: rotuloDelCobro });
  }
  return (
    <>
      <Selector
        dato="medio-de-cobro"
        etiqueta={textos.medio}
        textoDeElegir={textos.sinElegir}
        valor={destino.medioId}
        alCambiar={(medioId) => {
          if (medioId !== "") alCambiar({ medioId, cuentaId: "" });
        }}
        opciones={opciones}
        deshabilitado={deshabilitado}
      />
      {medio === undefined || medio.cuentas.length === 0 ? null : (
        <Selector
          dato="cuenta-de-cobro"
          etiqueta={textos.cuentaDeCobro}
          textoDeElegir={textos.sinElegir}
          valor={destino.cuentaId}
          alCambiar={(cuentaId) => {
            alCambiar({ medioId: destino.medioId, cuentaId });
          }}
          opciones={medio.cuentas.map((c) => ({ valor: c.cuentaDeCobroId, etiqueta: c.nombre }))}
          deshabilitado={deshabilitado}
        />
      )}
    </>
  );
}
