"use client";

import { useState } from "react";
import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import { Campo } from "../../componentes/Campo";
import { CampoImporte } from "../../componentes/CampoImporte";
import { CuerpoDeFormularioDeCaja } from "./CuerpoDeFormularioDeCaja";
import type { AccionDeCajaFuerte } from "./modelo-de-caja-fuerte";
import { useEnvioDeCaja } from "./useEnvioDeCaja";

type Valores = Readonly<{ importe: string; motivo: string }>;

/** El saldo inicial de una caja fuerte: importe (puede ser cero) y motivo. Repetir el toque manda la misma clave: se pone una sola vez. */
export function FormularioDeSaldoInicial({
  cajaFuerteId,
  registrar,
  alTerminar,
  alCancelar,
}: Readonly<{
  cajaFuerteId: string;
  registrar: AccionDeCajaFuerte;
  alTerminar: () => void;
  alCancelar: () => void;
}>) {
  const [valores, setValores] = useState<Valores>({ importe: "", motivo: "" });
  const { envio, enviarCon, rechazo, referenciaIncierta, ocupado } = useEnvioDeCaja<Valores>(
    (enviados, clave) => registrar({ claveDeIdempotencia: clave, cajaFuerteId, ...enviados }),
    alTerminar,
  );
  return (
    <CuerpoDeFormularioDeCaja
      alEnviar={() => {
        enviarCon(valores);
      }}
      textoDeEnviar={texto({}, "ventas.venta.validar")}
      puedeEnviar={valores.importe !== "" && valores.motivo.trim() !== "" && !envio.bloqueado}
      textoDeCancelar={texto({}, "caja.accion.cancelar")}
      alCancelar={alCancelar}
      ocupado={ocupado}
      enCurso={envio.enCurso}
      incierto={envio.estado.tipo === "incierto"}
      referenciaIncierta={referenciaIncierta}
      rechazo={rechazo}
      motivoQueNoPuede={envio.motivoQueNoPuede}
    >
      <CampoImporte
        dato="importe-de-saldo-inicial-de-caja-fuerte"
        etiqueta={texto({}, "ventas.cobro.importe")}
        valor={valores.importe}
        alCambiar={(importe) => {
          setValores((v) => ({ ...v, importe }));
        }}
        deshabilitado={ocupado}
      />
      <Campo
        dato="motivo-de-saldo-inicial-de-caja-fuerte"
        etiqueta={texto({}, "ventas.ticket.motivo")}
        valor={valores.motivo}
        alCambiar={(motivo) => {
          setValores((v) => ({ ...v, motivo }));
        }}
        deshabilitado={ocupado}
      />
    </CuerpoDeFormularioDeCaja>
  );
}
