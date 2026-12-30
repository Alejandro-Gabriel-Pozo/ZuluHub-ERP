"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { Respuesta } from "../../../../../../src/capacidades/experiencia/respuesta";
import { Boton } from "../../../componentes/Boton.cliente";
import { Aviso } from "../../../componentes/Aviso";
import { ErrorDelDetalle } from "../../../patrones/ErrorDelDetalle";
import { useEsperaTrasElAviso } from "../../../patrones/useEsperaTrasElAviso";
import type { TarjetaDeSinDescontar } from "./modelo-de-sin-descontar";
import estilos from "./SinDescontar.module.css";

export type AccionesDeSinDescontar = Readonly<{
  descontar: (
    pendienteId: string,
    confirmar: boolean,
  ) => Promise<Respuesta<Readonly<{ motivo: string | null }>>>;
  ajustar: (pendienteId: string) => Promise<Respuesta<unknown>>;
}>;

export type TextosDeLaTarjeta = Readonly<{
  cantidad: string;
  descontar: string;
  yaAjustado: string;
  confirmar: string;
  /** El texto de cada motivo que puede devolver «Descontar». */
  motivos: Readonly<Record<string, string>>;
}>;

/**
 * Un pendiente y sus dos salidas: «Descontar» (si da «va a quedar en negativo», el siguiente toque confirma) y «Ya lo ajusté», que pide un segundo toque porque no se deshace. Mientras envía no se puede volver a
 * tocar, y el servidor no descuenta dos veces aunque llegue repetido.
 */
export function TarjetaSinDescontar({
  tarjeta,
  puedeResolver,
  acciones,
  textos,
}: Readonly<{
  tarjeta: TarjetaDeSinDescontar;
  puedeResolver: boolean;
  acciones: AccionesDeSinDescontar;
  textos: TextosDeLaTarjeta;
}>) {
  const router = useRouter();
  const [enviando, iniciar] = useTransition();
  const [rechazo, setRechazo] = useState<
    Extract<Respuesta<unknown>, { ok: false }>["error"] | null
  >(null);
  const [motivo, setMotivo] = useState<string | null>(null);
  const [aConfirmar, setAConfirmar] = useState<object | null>(null);
  const negativoAvisado = rechazo?.codigo === "STOCK_CONTROL_AVISA";
  // Lo que se confirma tocando otra vez no responde al segundo toque del mismo gesto (ni a un Enter que quedó apretado): no se deshace.
  const esperaPorElNegativo = useEsperaTrasElAviso(negativoAvisado ? rechazo : null);
  const esperaPorElAjuste = useEsperaTrasElAviso(aConfirmar);

  /** Lo que ya cerró otra persona (o la anulación del ticket) sale de la lista. */
  const rechazar = (error: Extract<Respuesta<unknown>, { ok: false }>["error"]) => {
    setRechazo(error);
    if (error.codigo === "STOCK_PENDIENTE_YA_RESUELTO") router.refresh();
  };

  const descontar = () => {
    if (negativoAvisado && esperaPorElNegativo()) return;
    iniciar(async () => {
      const r = await acciones.descontar(tarjeta.id, negativoAvisado);
      if (!r.ok) {
        rechazar(r.error);
        return;
      }
      setRechazo(null);
      setMotivo(r.dato.motivo);
      if (r.dato.motivo === null) router.refresh();
    });
  };
  const ajustar = () => {
    if (aConfirmar === null) {
      setAConfirmar({});
      return;
    }
    if (esperaPorElAjuste()) return;
    iniciar(async () => {
      const r = await acciones.ajustar(tarjeta.id);
      if (!r.ok) {
        rechazar(r.error);
        return;
      }
      setRechazo(null);
      router.refresh();
    });
  };

  return (
    <li className={estilos["tarjeta"]}>
      <strong className={estilos["titulo"]}>{tarjeta.nombre}</strong>
      <span>
        {tarjeta.fecha}
        {tarjeta.ticket === null ? null : " · "}
        {tarjeta.ticket === null ? null : tarjeta.href === null ? (
          tarjeta.ticket
        ) : (
          <a className={estilos["enlace"]} href={tarjeta.href}>
            {tarjeta.ticket}
          </a>
        )}
      </span>
      <span>
        {textos.cantidad}: {tarjeta.cantidad}
      </span>
      <span className={estilos["suave"]}>{tarjeta.motivo}</span>
      {tarjeta.aviso === null ? null : <span>{tarjeta.aviso}</span>}
      {motivo === null ? null : (
        // Se intentó y todavía falta corregir eso: sin este aviso parecería que el botón no anda.
        <Aviso tono="peligro">{textos.motivos[motivo] ?? tarjeta.motivo}</Aviso>
      )}
      {rechazo === null ? null : <ErrorDelDetalle error={rechazo} />}
      {puedeResolver ? (
        <div className={estilos["acciones"]}>
          {tarjeta.sePuedeDescontar ? (
            <Boton enviando={enviando} alTocar={descontar}>
              {textos.descontar}
            </Boton>
          ) : null}
          <Boton variante="secundaria" enviando={enviando} alTocar={ajustar}>
            {aConfirmar === null ? textos.yaAjustado : textos.confirmar}
          </Boton>
        </div>
      ) : null}
    </li>
  );
}
