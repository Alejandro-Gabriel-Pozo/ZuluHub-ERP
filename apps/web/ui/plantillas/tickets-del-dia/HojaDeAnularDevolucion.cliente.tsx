"use client";

import { useEffect, useRef, useState } from "react";
import type { Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import { Aviso } from "../../componentes/Aviso";
import { Boton } from "../../componentes/Boton.cliente";
import { Campo } from "../../componentes/Campo";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import { Superposicion } from "../../patrones/Superposicion";
import estilosDeCobrar from "../cobrar/Cobrar.module.css";
import { type TextosDeCobrar } from "../cobrar/textos-de-cobrar";
import { useEnvioDelPedido } from "../cobrar/useEnvioDelPedido.cliente";
import type { DevolucionAnulada } from "./modelo-de-devolver";

export type PropsDeHojaDeAnularDevolucion = Readonly<{
  devolucionId: string;
  textosDeCobrar: TextosDeCobrar;
  anular: (pedido: unknown) => Promise<Respuesta<DevolucionAnulada>>;
  alCancelar: () => void;
  /** Quedó anulada (o ya lo estaba con esta clave): quien la abrió cierra la hoja y vuelve a leer la ficha. */
  alAnulada: () => void;
  /** El servidor rechazó (cualquier motivo, p. ej. otra persona ya la anuló): quien la abrió relee la ficha. Una vez por rechazo. */
  alRechazada?: (() => void) | undefined;
  esperaEntreVerificacionesMs?: number | undefined;
}>;

/**
 * Anular una devolución entera (hoja de la ficha; SUPUESTO (DEC-VEN-005) de Padre del 30/11/2026): el motivo, «Cancelar» y «Anular», con el mismo orden de botones de toda hoja de anular. El servidor decide el resto
 * (el permiso, que la sesión de la devolución siga abierta, que no esté ya anulada) y cualquier rechazo sale como el genérico dentro de la hoja. Idempotente por intento: la clave y el pedido se fijan en el
 * primer envío; un doble toque o dos pestañas son UNA anulación.
 */
export function HojaDeAnularDevolucion({
  devolucionId,
  textosDeCobrar,
  anular,
  alCancelar,
  alAnulada,
  alRechazada,
  esperaEntreVerificacionesMs,
}: PropsDeHojaDeAnularDevolucion) {
  const [motivo, setMotivo] = useState("");
  const [sinMotivo, setSinMotivo] = useState(false);
  const { envio, enviar, inesperado } = useEnvioDelPedido<DevolucionAnulada>({
    mandar: anular,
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
    alAnulada();
  }, [hecho, alAnulada]);

  const rechazo = envio.estado.tipo === "rechazado" ? envio.estado.rechazo : null;
  const rechazoAvisado = useRef<unknown>(null);
  useEffect(() => {
    if (rechazo === null || rechazoAvisado.current === rechazo) return;
    rechazoAvisado.current = rechazo;
    alRechazada?.();
  }, [rechazo, alRechazada]);

  const alAnular = () => {
    const escrito = motivo.trim();
    if (escrito === "") {
      setSinMotivo(true);
      return;
    }
    enviar({ devolucionId, motivo: escrito });
  };

  return (
    <Superposicion
      abierta
      titulo={textosDeCobrar.anular}
      proposito="confirmar"
      alCerrar={alCancelar}
      cerrable={!congelado}
      etiquetaDeCerrar={textosDeCobrar.cerrar}
    >
      <div className={estilosDeCobrar["cuerpo"]}>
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
        {envio.sinRespuesta ? (
          <Aviso tono="aviso">{textosDeCobrar.anularSinRespuesta}</Aviso>
        ) : null}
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
            variante="peligro"
            ancho="completo"
            deshabilitado={envio.apagado}
            motivo={envio.motivoDelBoton}
            enviando={envio.enCurso}
            textoEnviando={textosDeCobrar.enviando}
            alTocar={alAnular}
          >
            {textosDeCobrar.anular}
          </Boton>
        </div>
      </div>
    </Superposicion>
  );
}
