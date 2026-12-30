"use client";

import { useEffect, useState } from "react";
import type { Respuesta } from "../../../../../../src/capacidades/experiencia/respuesta";
import { Aviso } from "../../../componentes/Aviso";
import { Boton } from "../../../componentes/Boton.cliente";
import { ErrorDelDetalle } from "../../../patrones/ErrorDelDetalle";
import { Superposicion } from "../../../patrones/Superposicion";
import { Pila } from "../../../primitivas/Pila";
import { Texto } from "../../../primitivas/Texto";
import { irAPorDefecto } from "../nueva/apoyo-de-nueva-compra";
import { useEnvioDeLaCompra } from "../nueva/useEnvioDeLaCompra.cliente";
import { RUTA_DE_SIN_CONFIRMAR } from "../rutas-de-compras";
import { comoRegistro } from "../facturas/apoyo-de-facturas";
import type { TextosDeSinConfirmar } from "./textos-de-sin-confirmar";

export type PropsDeConfirmar = Readonly<{
  comprobanteId: string;
  /** Lo que muestra la hoja: el comprobante con su proveedor, la fecha y el IVA, ya armados. */
  titulo: string;
  detalle: string;
  /** `confirmarDatosFiscalesAccion`: el pedido sale con la clave del intento y el comprobante. */
  confirmar: (
    pedido: unknown,
  ) => Promise<Respuesta<Readonly<{ comprobanteId: string; yaExistia: boolean }>>>;
  textos: TextosDeSinConfirmar;
  irA?: (ruta: string) => void;
  esperaEntreVerificacionesMs?: number | undefined;
}>;

/** «Confirmar datos fiscales» de un comprobante: pide confirmación en una hoja; el envío es el de un intento (no hay dos confirmaciones) y al terminar recarga la lista. Mostrar no es autorizar. */
export function ConfirmarDatosFiscales({
  comprobanteId,
  titulo,
  detalle,
  confirmar,
  textos,
  irA = irAPorDefecto,
  esperaEntreVerificacionesMs,
}: PropsDeConfirmar) {
  const [abierta, setAbierta] = useState(false);
  const { envio, comprar, inesperado } = useEnvioDeLaCompra({
    accion: comoRegistro(confirmar, (c) => c.comprobanteId),
    diccionario: {},
    esperaEntreVerificacionesMs,
  });
  const { estado } = envio;
  const hecho = estado.tipo === "hecho";
  const incierto = estado.tipo === "incierto";

  useEffect(() => {
    if (hecho) irA(RUTA_DE_SIN_CONFIRMAR);
  }, [hecho, irA]);

  return (
    <>
      <Boton
        variante="secundaria"
        alTocar={() => {
          setAbierta(true);
        }}
      >
        {textos.confirmar}
      </Boton>
      <Superposicion
        abierta={abierta}
        proposito="editar"
        titulo={textos.confirmar}
        alCerrar={() => {
          setAbierta(false);
        }}
        cerrable={!envio.enCurso}
        etiquetaDeCerrar={textos.cerrar}
      >
        <Pila separacion={3}>
          <Texto>{titulo}</Texto>
          <Texto>{detalle}</Texto>
          {estado.tipo === "rechazado" ? <ErrorDelDetalle error={estado.rechazo} /> : null}
          {incierto ? (
            <Aviso
              tono="aviso"
              accion={
                envio.enCurso ? undefined : (
                  <Boton ancho="completo" variante="secundaria" alTocar={envio.enviar}>
                    {textos.reintentar}
                  </Boton>
                )
              }
            >
              <Texto>{envio.motivoQueNoPuede ?? ""}</Texto>
              {inesperado?.referencia === undefined ? null : <Texto>{inesperado.referencia}</Texto>}
            </Aviso>
          ) : null}
          <Boton
            variante="secundaria"
            alTocar={() => {
              setAbierta(false);
            }}
            deshabilitado={envio.enCurso || hecho}
          >
            {textos.cancelar}
          </Boton>
          <Boton
            ancho="completo"
            alTocar={() => {
              if (envio.enCurso || incierto || hecho) return;
              comprar({ comprobanteId });
            }}
            enviando={envio.enCurso || hecho}
            textoEnviando={textos.enviando}
            deshabilitado={!envio.enCurso && !hecho && envio.bloqueado}
            motivo={incierto ? undefined : envio.motivoQueNoPuede}
          >
            {textos.confirmar}
          </Boton>
        </Pila>
      </Superposicion>
    </>
  );
}
