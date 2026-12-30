"use client";

import { useEffect, useRef, useState } from "react";
import type { Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import { Boton } from "../../componentes/Boton.cliente";
import { Campo } from "../../componentes/Campo";
import { CampoImporte } from "../../componentes/CampoImporte";
import { Casilla } from "../../componentes/Casilla";
import { Selector } from "../../componentes/Selector";
import { Aviso } from "../../componentes/Aviso";
import { AvisoDeEnvio } from "../../patrones/AvisoDeEnvio";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import { formatearImporte } from "../../patrones/formato-fiscal";
import { Superposicion } from "../../patrones/Superposicion";
import { CODIGO_DE_AVISO_DE_EFECTIVO, useAvisoDeEfectivoNegativo } from "../caja/efectivo-negativo";
import estilosDeCobrar from "../cobrar/Cobrar.module.css";
import { type TextosDeCobrar } from "../cobrar/textos-de-cobrar";
import { useEnvioDelPedido } from "../cobrar/useEnvioDelPedido.cliente";
import {
  importeEscrito,
  nombreDeLaLinea,
  nombreDelMedioParaDevolver,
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
  /** La persona tiene `devoluciones.registrar_sin_nota_de_credito` (lo leyó el servidor): se ofrece la casilla. Es solo una ayuda: el servidor lo vuelve a exigir. */
  ofreceSinNota?: boolean | undefined;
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
  ofreceSinNota = false,
  esperaEntreVerificacionesMs,
}: PropsDeHojaDeDevolver) {
  const [importes, setImportes] = useState<Readonly<Record<string, string>>>({});
  const [otras, setOtras] = useState<readonly OtraLinea[]>([]);
  const [motivo, setMotivo] = useState("");
  const [sinNota, setSinNota] = useState(false);
  const [sinMotivo, setSinMotivo] = useState(false);
  const proximaClave = useRef(0);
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
  const aviso = useAvisoDeEfectivoNegativo(rechazo, [importes, otras, motivo, sinNota]);
  const rechazoAvisado = useRef<unknown>(null);
  useEffect(() => {
    if (rechazo === null || rechazoAvisado.current === rechazo) return;
    rechazoAvisado.current = rechazo;
    // El aviso de la caja en negativo no cambió nada en el servidor: no hay qué releer.
    if (rechazo.codigo !== CODIGO_DE_AVISO_DE_EFECTIVO) alRechazado?.();
  }, [rechazo, alRechazado]);

  // ¿Sale plata en mano? Algún importe escrito en un medio en efectivo, de los del cobro o de los sumados.
  const saleEfectivo =
    hoja.lineas.some(
      (l) => l.medioTipo === "EFECTIVO" && importeEscrito(importes[claveDeLaLinea(l)] ?? ""),
    ) ||
    otras.some(
      (o) =>
        importeEscrito(o.importe) &&
        hoja.medios.some((m) => m.medioDePagoId === o.medioId && m.medioTipo === "EFECTIVO"),
    );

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
    // Los medios que se sumaron además de los del cobro (VFCP-10): solo van los que tienen medio e importe escritos; el servidor valida el par, el tope y que no se repita.
    for (const o of otras) {
      if (o.medioId === "" || !importeEscrito(o.importe)) continue;
      lineas.push({
        medioDePagoId: o.medioId,
        cuentaDeCobroId: o.cuentaId === "" ? null : o.cuentaId,
        importe: o.importe,
      });
    }
    if (lineas.length === 0) return;
    if (escrito === "") {
      setSinMotivo(true);
      return;
    }
    if (!aviso.alEnviar()) return;
    enviar({
      ...(aviso.activo ? { confirmaEfectivoNegativo: true } : {}),
      cobranzaId: hoja.cobranzaId,
      lineas,
      motivo: escrito,
      ...(sinNota ? { sinNotaDeCredito: true } : {}),
    });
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
        <Aviso tono="aviso">{textos.devolucionSinStock}</Aviso>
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
        {otras.map((o) => {
          const medio = hoja.medios.find((m) => m.medioDePagoId === o.medioId);
          return (
            <div key={o.clave} className={estilosDeCobrar["fila"]}>
              <Selector
                dato="medio-de-cobro"
                etiqueta={textosDeCobrar.medio}
                textoDeElegir={textosDeCobrar.sinElegir}
                valor={o.medioId}
                alCambiar={(medioId) => {
                  setOtras((previas) =>
                    previas.map((p) => (p.clave === o.clave ? { ...p, medioId, cuentaId: "" } : p)),
                  );
                }}
                opciones={hoja.medios.map((m) => ({
                  valor: m.medioDePagoId,
                  etiqueta: nombreDelMedioParaDevolver(m),
                }))}
                deshabilitado={congelado}
              />
              {medio === undefined || medio.cuentas.length === 0 ? null : (
                <Selector
                  dato="cuenta-de-cobro"
                  etiqueta={textosDeCobrar.cuentaDeCobro}
                  textoDeElegir={textosDeCobrar.sinElegir}
                  valor={o.cuentaId}
                  alCambiar={(cuentaId) => {
                    setOtras((previas) =>
                      previas.map((p) => (p.clave === o.clave ? { ...p, cuentaId } : p)),
                    );
                  }}
                  opciones={medio.cuentas.map((c) => ({
                    valor: c.cuentaDeCobroId,
                    etiqueta: c.nombre,
                  }))}
                  deshabilitado={congelado}
                />
              )}
              <CampoImporte
                dato="importe-de-devolucion"
                etiqueta={textosDeCobrar.importe}
                valor={o.importe}
                alCambiar={(importe) => {
                  setOtras((previas) =>
                    previas.map((p) => (p.clave === o.clave ? { ...p, importe } : p)),
                  );
                }}
                deshabilitado={congelado}
              />
              <Boton
                variante="secundaria"
                deshabilitado={congelado}
                alTocar={() => {
                  setOtras((previas) => previas.filter((p) => p.clave !== o.clave));
                }}
              >
                {textosDeCobrar.quitar}
              </Boton>
            </div>
          );
        })}
        {hoja.medios.length === 0 ? null : (
          <Boton
            variante="secundaria"
            deshabilitado={congelado}
            alTocar={() => {
              proximaClave.current += 1;
              setOtras((previas) => [
                ...previas,
                {
                  clave: `otra-${String(proximaClave.current)}`,
                  medioId: "",
                  cuentaId: "",
                  importe: "",
                },
              ]);
            }}
          >
            {textosDeCobrar.agregarOtroMedio}
          </Boton>
        )}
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
        {ofreceSinNota ? (
          <Casilla
            dato="devolver-sin-nota-de-credito"
            etiqueta={textos.devolverSinNota}
            marcada={sinNota}
            alCambiar={setSinNota}
            apagada={congelado}
          />
        ) : null}
        {aviso.rechazo === null ? null : <ErrorDeRespuesta error={aviso.rechazo} />}
        {aviso.indicacion}
        {inesperado === null ? null : <ErrorDeRespuesta error={inesperado} />}
        <AvisoDeEnvio operacion="devolucion" envio={envio} enEfectivo={saleEfectivo} />
        <div className={estilosDeCobrar["acciones"]}>
          <Boton
            variante="secundaria"
            ancho="completo"
            deshabilitado={congelado}
            alTocar={aviso.activo ? aviso.corregir : alCancelar}
          >
            {aviso.activo ? aviso.textoDeCorregir : textosDeCobrar.cancelar}
          </Boton>
          <Boton
            ancho="completo"
            deshabilitado={envio.apagado}
            motivo={envio.motivoDelBoton}
            enviando={envio.enCurso}
            textoEnviando={textosDeCobrar.enviando}
            alTocar={alDevolver}
          >
            {aviso.activo ? aviso.textoDeRegistrarIgual : textos.devolver}
          </Boton>
        </div>
      </div>
    </Superposicion>
  );
}

/** Un medio que se suma además de los del cobro: lo elegido y el importe escrito (el servidor valida todo). */
type OtraLinea = Readonly<{ clave: string; medioId: string; cuentaId: string; importe: string }>;

/** Una línea es el par (medio, cuenta): la clave del estado y del `key` de React. */
function claveDeLaLinea(l: Readonly<{ medioDePagoId: string; cuentaDeCobroId: string | null }>) {
  return `${l.medioDePagoId}:${l.cuentaDeCobroId ?? ""}`;
}
