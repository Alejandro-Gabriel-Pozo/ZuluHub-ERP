"use client";

import { useEffect, useRef, useState } from "react";
import type { Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import { Boton } from "../../componentes/Boton.cliente";
import { Campo } from "../../componentes/Campo";
import { CampoImporte } from "../../componentes/CampoImporte";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import { formatearImporte } from "../../patrones/formato-fiscal";
import { Superposicion } from "../../patrones/Superposicion";
import estilosDeCobrar from "../cobrar/Cobrar.module.css";
import { type TextosDeCobrar } from "../cobrar/textos-de-cobrar";
import { useEnvioDelPedido } from "../cobrar/useEnvioDelPedido.cliente";
import {
  importeEscrito,
  nombreDeLaLinea,
  type DevolucionHecha,
  type HojaDeDevolver,
} from "./modelo-de-devolver";
import type { TextosDeTicketsDelDia } from "./textos-de-tickets-del-dia";

export type PropsDeHojaDeDevolver = Readonly<{
  hoja: HojaDeDevolver;
  textos: TextosDeTicketsDelDia;
  /** Motivo, «Cancelar», «Cerrar», «Enviando» y los avisos de conexión: los mismos de la hoja de anular el ticket. */
  textosDeCobrar: TextosDeCobrar;
  devolver: (pedido: unknown) => Promise<Respuesta<DevolucionHecha>>;
  alCancelar: () => void;
  /** Se devolvió (o ya estaba devuelto con esta clave): quien la abrió cierra la hoja y vuelve a leer la ficha. */
  alDevuelto: () => void;
  /** El servidor rechazó (cualquier motivo): quien la abrió puede releer la ficha. Una vez por rechazo. */
  alRechazado?: (() => void) | undefined;
  esperaEntreVerificacionesMs?: number | undefined;
}>;

/**
 * Devolver lo cobrado de un ticket (hoja de la ficha; SUPUESTO (DEC-VEN-005) de Padre del 30/11/2026): un importe por cada medio con que se cobró, el motivo, «Cancelar» y «Devolver». Lo escrito en cero o
 * vacío no se manda; sin ningún importe el botón no hace nada. La pantalla NO replica ninguna regla: el tope por cobranza, el permiso (`devoluciones.registrar`), la caja abierta y el efectivo que no alcanza los decide
 * el servidor y cualquier rechazo sale como el genérico dentro de la hoja. Idempotente por intento: la clave y el pedido se fijan en el primer envío y se repiten en cada reintento (doble toque, corte de red);
 * mientras el envío corre o está incierto no se puede cerrar ni editar.
 */
export function HojaDeDevolver({
  hoja,
  textos,
  textosDeCobrar,
  devolver,
  alCancelar,
  alDevuelto,
  alRechazado,
  esperaEntreVerificacionesMs,
}: PropsDeHojaDeDevolver) {
  const [importes, setImportes] = useState<Readonly<Record<string, string>>>({});
  const [motivo, setMotivo] = useState("");
  const [sinMotivo, setSinMotivo] = useState(false);
  const { envio, enviar, inesperado } = useEnvioDelPedido<DevolucionHecha>({
    mandar: devolver,
    textos: {
      sinConexion: textosDeCobrar.noSePuedeEnviar,
      verificando: textosDeCobrar.verificando,
    },
    esperaEntreVerificacionesMs,
  });
  const congelado = envio.enCurso || envio.estado.tipo === "incierto";

  const hecho = envio.estado.tipo === "hecho";
  const avisado = useRef(false);
  useEffect(() => {
    if (!hecho || avisado.current) return;
    avisado.current = true;
    alDevuelto();
  }, [hecho, alDevuelto]);

  const rechazo = envio.estado.tipo === "rechazado" ? envio.estado.rechazo : null;
  const rechazoAvisado = useRef<unknown>(null);
  useEffect(() => {
    if (rechazo === null || rechazoAvisado.current === rechazo) return;
    rechazoAvisado.current = rechazo;
    alRechazado?.();
  }, [rechazo, alRechazado]);

  const alDevolver = () => {
    const escrito = motivo.trim();
    const lineas = hoja.lineas.flatMap((l) => {
      const importe = importes[claveDeLaLinea(l)] ?? "";
      return importeEscrito(importe)
        ? [
            {
              medioDePagoId: l.medioDePagoId,
              cuentaDeCobroId: l.cuentaDeCobroId,
              importe,
            },
          ]
        : [];
    });
    if (lineas.length === 0) return;
    if (escrito === "") {
      setSinMotivo(true);
      return;
    }
    enviar({ cobranzaId: hoja.cobranzaId, lineas, motivo: escrito });
  };

  return (
    <Superposicion
      abierta
      titulo={textos.devolver}
      proposito="confirmar"
      alCerrar={alCancelar}
      cerrable={!congelado}
      etiquetaDeCerrar={textosDeCobrar.cerrar}
    >
      <div className={estilosDeCobrar["cuerpo"]}>
        {hoja.lineas.map((l) => (
          <CampoImporte
            key={claveDeLaLinea(l)}
            dato="importe-de-devolucion"
            etiqueta={nombreDeLaLinea(l)}
            ayuda={formatearImporte(l.cobrado.monto)}
            valor={importes[claveDeLaLinea(l)] ?? ""}
            alCambiar={(v) => {
              setImportes((previo) => ({ ...previo, [claveDeLaLinea(l)]: v }));
            }}
            deshabilitado={congelado}
          />
        ))}
        <Campo
          dato="motivo-de-devolucion"
          etiqueta={textosDeCobrar.motivo}
          autoComplete="off"
          valor={motivo}
          alCambiar={(v) => {
            setMotivo(v);
            setSinMotivo(false);
          }}
          error={sinMotivo ? textosDeCobrar.motivoObligatorio : undefined}
          deshabilitado={congelado}
        />
        {envio.estado.tipo === "rechazado" ? (
          <ErrorDeRespuesta error={envio.estado.rechazo} />
        ) : null}
        {inesperado === null ? null : <ErrorDeRespuesta error={inesperado} />}
        <div className={estilosDeCobrar["acciones"]}>
          <Boton
            variante="secundaria"
            ancho="completo"
            deshabilitado={congelado}
            alTocar={alCancelar}
          >
            {textosDeCobrar.cancelar}
          </Boton>
          <Boton
            ancho="completo"
            deshabilitado={envio.bloqueado}
            motivo={envio.motivoQueNoPuede}
            enviando={envio.enCurso}
            textoEnviando={textosDeCobrar.enviando}
            alTocar={alDevolver}
          >
            {textos.devolver}
          </Boton>
        </div>
      </div>
    </Superposicion>
  );
}

/** Una línea es el par (medio, cuenta): la clave del estado y del `key` de React. */
function claveDeLaLinea(l: Readonly<{ medioDePagoId: string; cuentaDeCobroId: string | null }>) {
  return `${l.medioDePagoId}:${l.cuentaDeCobroId ?? ""}`;
}
