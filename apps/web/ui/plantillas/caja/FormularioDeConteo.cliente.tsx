"use client";

import { useState } from "react";
import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import {
  importeATexto,
  importeDesdeTexto,
  restar,
} from "../../../../../src/primitivas/dinero/importe";
import { ARS } from "../../../../../src/primitivas/dinero/moneda";
import { Campo } from "../../componentes/Campo";
import { CampoImporte } from "../../componentes/CampoImporte";
import { formatearImporte } from "../../patrones/formato-fiscal";
import { Texto } from "../../primitivas/Texto";
import { CuerpoDeFormularioDeCaja } from "./CuerpoDeFormularioDeCaja";
import type { AccionDeCajaFuerte } from "./modelo-de-caja-fuerte";
import { useEnvioDeCaja } from "./useEnvioDeCaja";

type Valores = Readonly<{ contado: string; motivo: string }>;

/**
 * «Contar la caja fuerte»: se ve el saldo del sistema y la diferencia con lo contado (solo una vista previa; el ajuste lo calcula el servidor). Viaja el saldo que se mostraba: si cambió mientras se contaba,
 * el servidor no asienta nada y pide volver a contar. «Cancelar» recarga, así se vuelve a contar con el saldo nuevo. Con diferencia, el motivo es obligatorio.
 */
export function FormularioDeConteo({
  cajaFuerteId,
  saldo,
  registrar,
  alTerminar,
  alCancelar,
}: Readonly<{
  cajaFuerteId: string;
  /** El saldo que leyó el servidor, como texto decimal. */
  saldo: string;
  registrar: AccionDeCajaFuerte;
  alTerminar: () => void;
  alCancelar: () => void;
}>) {
  const [valores, setValores] = useState<Valores>({ contado: "", motivo: "" });
  const { envio, enviarCon, rechazo, referenciaIncierta, ocupado } = useEnvioDeCaja<Valores>(
    (enviados, clave) =>
      registrar({ claveDeIdempotencia: clave, cajaFuerteId, saldoVisto: saldo, ...enviados }),
    alTerminar,
  );
  const diferencia =
    valores.contado === ""
      ? null
      : importeATexto(
          restar(importeDesdeTexto(ARS, valores.contado), importeDesdeTexto(ARS, saldo)),
        );
  const conDiferencia = diferencia !== null && !/^-?0(\.0+)?$/.test(diferencia);
  return (
    <CuerpoDeFormularioDeCaja
      alEnviar={() => {
        enviarCon(valores);
      }}
      textoDeEnviar={texto({}, "caja.accion.guardar")}
      puedeEnviar={
        diferencia !== null && (!conDiferencia || valores.motivo.trim() !== "") && !envio.bloqueado
      }
      textoDeCancelar={texto({}, "caja.accion.cancelar")}
      alCancelar={alCancelar}
      ocupado={ocupado}
      enCurso={envio.enCurso}
      incierto={envio.estado.tipo === "incierto"}
      referenciaIncierta={referenciaIncierta}
      rechazo={rechazo}
      motivoQueNoPuede={envio.motivoQueNoPuede}
    >
      <Texto variante="suave">
        {`${texto({}, "caja.fuerte.saldo_del_sistema")}: ${formatearImporte(saldo)}`}
      </Texto>
      <CampoImporte
        dato="importe-contado-de-caja-fuerte"
        etiqueta={texto({}, "caja.arqueo.contado")}
        valor={valores.contado}
        alCambiar={(contado) => {
          setValores((v) => ({ ...v, contado }));
        }}
        deshabilitado={ocupado}
      />
      {diferencia === null ? null : (
        <Texto variante="suave">
          {`${texto({}, "caja.arqueo.diferencia")}: ${formatearImporte(diferencia)}`}
        </Texto>
      )}
      <Campo
        dato="motivo-de-conteo-de-caja-fuerte"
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
