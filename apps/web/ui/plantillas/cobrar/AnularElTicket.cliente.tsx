"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import type { Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import { Aviso } from "../../componentes/Aviso";
import { Boton } from "../../componentes/Boton.cliente";
import { Campo } from "../../componentes/Campo";
import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import { formatearImporte, formatearImporteSinCortes } from "../../patrones/formato-fiscal";
import { Superposicion } from "../../patrones/Superposicion";
import estilos from "./Cobrar.module.css";
import { MedioDeLaDevolucion, type Destino } from "./MedioDeLaDevolucion.cliente";
import {
  cambiosDeMedio,
  destinoDeLaLinea,
  esLaPrimeraDeSuPar,
  parDeLaLinea,
  seDevuelveATarjeta,
  type DevolucionAlAnular,
} from "./modelo-de-anular";
import { type TicketAnulado, type VentaCobrada } from "./modelo-de-cobro";
import { avisoDeLoQueQuedaAFavor, type TextosDeCobrar } from "./textos-de-cobrar";
import { useEnvioDelPedido } from "./useEnvioDelPedido.cliente";

export type PropsDeAnularElTicket = Readonly<{
  venta: Pick<VentaCobrada, "ticketId" | "ejemplarId" | "numero">;
  textos: TextosDeCobrar;
  /**
   * VFCP-9: el ticket está COBRADO y anular devuelve el dinero en la misma operación. Todo lo que muestra viene del servidor (lo que se devuelve por medio, lo ya devuelto, la única caja abierta);
   * del pedido solo viaja la caja. Ausente o `null`: se anula como siempre (ticket sin cobrar, o sin nada por devolver).
   */
  devolucion?: DevolucionAlAnular | null | undefined;
  /** Venta a cuenta con pagos: lo que el cliente ya pagó y le queda a favor al anularla (lo calcula el servidor). Se avisa antes de anular (dueño, 26/12/2026). */
  quedaAFavor?: Readonly<{ monto: string }> | undefined;
  /** Solo cuando queda menos que lo pagado, porque parte del saldo ya se usó en otra venta: lo pagado. */
  yaPagado?: Readonly<{ monto: string }> | undefined;
  /** Solo si quien anula puede compensar: ante una venta compensada se le ofrece ir en vez de decirle a quién pedírselo (dueño, 26/12/2026). El servidor decide igual. */
  accesoACompensar?: Readonly<{ href: string; texto: string }> | undefined;
  anular: (pedido: unknown) => Promise<Respuesta<TicketAnulado>>;
  alCancelar: () => void;
  /** El ticket quedó anulado: la vista «Resultado» muestra «Anulado», el número, el motivo y «Nueva venta». */
  alAnulado: (ticket: TicketAnulado, motivo: string) => void;
  /** El servidor rechazó la anulación (cualquier motivo): quien la abrió puede releer el ticket (en «Tickets del día», por si otra persona ya lo anuló). Una vez por rechazo. */
  alRechazado?: (() => void) | undefined;
  nuevoId: () => string;
  esperaEntreVerificacionesMs?: number | undefined;
}>;

/**
 * Anular el ticket recién cobrado (decisión 172: «anular todo», con motivo; maqueta `venta-rapida-v4.html`). El motivo es obligatorio en la pantalla («Escribí el motivo») y el servidor decide el
 * resto (su largo, que el día siga abierto, que el ticket no tenga comprobante vigente): cualquier rechazo sale como el genérico. Idempotente por intento: el id del ejemplar de anulación se genera
 * UNA vez y se repite con la clave en cada reintento; un doble toque es una sola anulación. Es un cuadro de diálogo (`Superposicion`, propósito «confirmar»; maqueta `vDlg`, DDD:294): mientras el envío corre o
 * está incierto no se puede cerrar. Orden de los botones: «Cancelar» y después «Anular» (el dueño, 18/11/2026: rige en todas las hojas de anular). Anulado, avisa a quien lo abrió (`alAnulado`) y la vista «Resultado» muestra el resto.
 */
export function AnularElTicket({
  venta,
  textos,
  devolucion,
  quedaAFavor,
  yaPagado,
  accesoACompensar,
  anular,
  alCancelar,
  alAnulado,
  alRechazado,
  nuevoId,
  esperaEntreVerificacionesMs,
}: PropsDeAnularElTicket) {
  const cobrado = devolucion !== undefined && devolucion !== null;
  // Sin una caja abierta no se anula un ticket cobrado: la hoja lo dice y solo ofrece «Cancelar» (el servidor lo rechazaría igual: la pantalla no replica la regla, solo no ofrece lo que no puede).
  const sinCaja = cobrado && devolucion.caja === null;
  const [motivo, setMotivo] = useState("");
  const [sinMotivo, setSinMotivo] = useState(false);
  const [destinos, setDestinos] = useState<Readonly<Record<string, Destino>>>({});
  const ejemplarNuevoId = useRef<string | null>(null);
  const { envio, enviar, inesperado } = useEnvioDelPedido<TicketAnulado>({
    mandar: anular,
    textos: { sinConexion: textos.noSePuedeEnviar, verificando: textos.verificando },
    esperaEntreVerificacionesMs,
  });
  const congelado = envio.enCurso || envio.estado.tipo === "incierto";

  // Anulado: avisa una sola vez y el cuadro se cierra (lo desmonta quien lo abrió).
  const avisado = useRef(false);
  const anulado = envio.estado.tipo === "hecho" ? envio.estado.valor : null;
  useEffect(() => {
    if (anulado === null || avisado.current) return;
    avisado.current = true;
    alAnulado(anulado, motivo.trim());
  }, [anulado, alAnulado, motivo]);

  // Rechazado: avisa una sola vez por rechazo (un reintento con otro rechazo avisa de nuevo).
  const rechazo = envio.estado.tipo === "rechazado" ? envio.estado.rechazo : null;
  const rechazoAvisado = useRef<unknown>(null);
  useEffect(() => {
    if (rechazo === null || rechazoAvisado.current === rechazo) return;
    rechazoAvisado.current = rechazo;
    alRechazado?.();
  }, [rechazo, alRechazado]);

  const alAnular = () => {
    const escrito = motivo.trim();
    if (escrito === "") {
      setSinMotivo(true);
      return;
    }
    ejemplarNuevoId.current ??= nuevoId();
    const cambios = cobrado ? cambiosDeMedio(devolucion.lineas ?? [], destinos) : [];
    enviar({
      ticketId: venta.ticketId,
      ejemplarBaseId: venta.ejemplarId,
      ejemplarNuevoId: ejemplarNuevoId.current,
      motivo: escrito,
      ...(cobrado && devolucion.caja !== null ? { cajaId: devolucion.caja.cajaId } : {}),
      ...(cambios.length === 0 ? {} : { cambiosDeMedio: cambios }),
    });
  };

  return (
    <Superposicion
      abierta
      titulo={cobrado ? textos.anularYDevolver : textos.anular}
      proposito="confirmar"
      alCerrar={alCancelar}
      cerrable={!congelado}
      etiquetaDeCerrar={textos.cerrar}
    >
      <div className={estilos["cuerpo"]}>
        {cobrado ? (
          sinCaja ? (
            <Aviso tono="aviso">{textos.abrirLaCajaParaDevolver}</Aviso>
          ) : (
            <div className={estilos["cuerpo"]}>
              {devolucion.yaDevuelto === null ? null : (
                <p className={estilos["total"]} data-devuelto-antes>
                  <span>{textos.devueltoEnParteAntes}</span>
                  <span>{formatearImporte(devolucion.yaDevuelto.monto)}</span>
                </p>
              )}
              <p>{textos.seDevuelveEnCaja}</p>
              <ul className={estilos["resumen"]}>
                {devolucion.caja?.nombre == null ? null : (
                  <li>
                    <span>{textos.caja}</span>
                    <span>{devolucion.caja.nombre}</span>
                  </li>
                )}
                {(devolucion.lineas ?? []).map((l, i, lineas) => (
                  <Fragment key={l.clave}>
                    <li data-linea-devuelta>
                      <span>{l.rotulo}</span>
                      <span>{formatearImporte(l.importe.monto)}</span>
                    </li>
                    {esLaPrimeraDeSuPar(lineas, i) ? (
                      <li>
                        <div className={estilos["medioDeLaLinea"]} data-medio-de-la-devolucion>
                          <MedioDeLaDevolucion
                            destino={destinoDeLaLinea(l, destinos)}
                            medios={devolucion.medios}
                            medioDelCobro={l.medioDePagoId}
                            rotuloDelCobro={l.rotulo}
                            textos={textos}
                            deshabilitado={congelado}
                            alCambiar={(destino) => {
                              setDestinos((previos) => ({
                                ...previos,
                                [parDeLaLinea(l)]: destino,
                              }));
                            }}
                          />
                        </div>
                      </li>
                    ) : null}
                  </Fragment>
                ))}
              </ul>
              {seDevuelveATarjeta(devolucion, destinos) ? (
                <Aviso tono="aviso">{textos.reversoEnPosnet}</Aviso>
              ) : null}
              {devolucion.lineas === null ? null : (
                <p className={estilos["total"]}>
                  <strong>{textos.total}</strong>
                  <strong>{formatearImporte(devolucion.total.monto)}</strong>
                </p>
              )}
            </div>
          )
        ) : null}
        {quedaAFavor === undefined ? null : (
          <Aviso tono="aviso">
            {avisoDeLoQueQuedaAFavor(
              formatearImporteSinCortes(quedaAFavor.monto),
              yaPagado === undefined ? undefined : formatearImporteSinCortes(yaPagado.monto),
            )}
          </Aviso>
        )}
        <Campo
          dato="motivo-de-anulacion"
          etiqueta={textos.motivo}
          autoComplete="off"
          valor={motivo}
          alCambiar={(v) => {
            setMotivo(v);
            setSinMotivo(false);
          }}
          error={sinMotivo ? textos.motivoObligatorio : undefined}
          deshabilitado={congelado}
        />
        {envio.estado.tipo !== "rechazado" ? null : accesoACompensar !== undefined &&
          envio.estado.rechazo.clave === "ventas.error.venta_compensada" ? (
          <Aviso
            tono="aviso"
            accion={
              <EnlaceDeAccion href={accesoACompensar.href}>{accesoACompensar.texto}</EnlaceDeAccion>
            }
          >
            {textos.ventaCompensadaConAcceso}
          </Aviso>
        ) : (
          <ErrorDeRespuesta error={envio.estado.rechazo} />
        )}
        {inesperado === null ? null : <ErrorDeRespuesta error={inesperado} />}
        <div className={estilos["acciones"]}>
          <Boton
            variante="secundaria"
            ancho="completo"
            deshabilitado={congelado}
            alTocar={alCancelar}
          >
            {textos.cancelar}
          </Boton>
          {sinCaja ? null : (
            <Boton
              variante="peligro"
              ancho="completo"
              deshabilitado={envio.bloqueado}
              motivo={envio.motivoQueNoPuede}
              enviando={envio.enCurso}
              textoEnviando={textos.enviando}
              alTocar={alAnular}
            >
              {cobrado ? textos.anularYDevolver : textos.anular}
            </Boton>
          )}
        </div>
      </div>
    </Superposicion>
  );
}
