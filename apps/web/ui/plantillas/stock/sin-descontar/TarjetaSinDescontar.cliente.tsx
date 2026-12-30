"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { Respuesta } from "../../../../../../src/capacidades/experiencia/respuesta";
import { Boton } from "../../../componentes/Boton.cliente";
import { ErrorDelDetalle } from "../../../patrones/ErrorDelDetalle";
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
  const [aConfirmar, setAConfirmar] = useState(false);
  const negativoAvisado = rechazo?.codigo === "STOCK_CONTROL_AVISA";

  const descontar = () => {
    iniciar(async () => {
      const r = await acciones.descontar(tarjeta.id, negativoAvisado);
      setRechazo(r.ok ? null : r.error);
      if (!r.ok) return;
      setMotivo(r.dato.motivo);
      if (r.dato.motivo === null) router.refresh();
    });
  };
  const ajustar = () => {
    if (!aConfirmar) {
      setAConfirmar(true);
      return;
    }
    iniciar(async () => {
      const r = await acciones.ajustar(tarjeta.id);
      setRechazo(r.ok ? null : r.error);
      if (r.ok) router.refresh();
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
      <span className={estilos["suave"]}>
        {motivo === null ? tarjeta.motivo : (textos.motivos[motivo] ?? tarjeta.motivo)}
      </span>
      {tarjeta.aviso === null ? null : <span>{tarjeta.aviso}</span>}
      {rechazo === null ? null : <ErrorDelDetalle error={rechazo} />}
      {puedeResolver ? (
        <div className={estilos["acciones"]}>
          {tarjeta.sePuedeDescontar ? (
            <Boton enviando={enviando} alTocar={descontar}>
              {textos.descontar}
            </Boton>
          ) : null}
          <Boton variante="secundaria" enviando={enviando} alTocar={ajustar}>
            {aConfirmar ? textos.confirmar : textos.yaAjustado}
          </Boton>
        </div>
      ) : null}
    </li>
  );
}
