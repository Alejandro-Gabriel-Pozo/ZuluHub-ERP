"use client";

import { useLayoutEffect, useRef } from "react";
import type { CodigoDeStock } from "../../../../../src/capacidades/experiencia/respuesta-de-stock";
import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import { Boton } from "../../componentes/Boton.cliente";
import { BotonDeEnvio } from "../../patrones/BotonDeEnvio.cliente";
import { Superposicion } from "../../patrones/Superposicion";
import estilosDeCobrar from "../cobrar/Cobrar.module.css";
import { useAperturaDelCobro } from "../venta/useAperturaDelCobro.cliente";

const sinAccion = () => undefined;

/** El título del aviso si la respuesta es la de mercadería ya vencida; `null` si no. */
export function tituloDeLoteVencido(
  error:
    Readonly<{ codigo: string; parametros?: Readonly<Record<string, string>> }> | null | undefined,
): string | null {
  return error?.codigo === ("STOCK_LOTE_VENCIDO_AVISA" satisfies CodigoDeStock)
    ? texto({}, "stock.lote_vencido.titulo", { fecha: error.parametros?.["fecha"] ?? "" })
    : null;
}

/**
 * «Este lote venció el …» (DEC-STK-039): va DENTRO del formulario de la entrada. «Cargar igual» reenvía el mismo formulario (la misma clave: no duplica) con `confirmarVencido`, que solo existe mientras
 * el aviso está abierto; «Corregir la fecha» (o Escape) lo cierra sin mandar nada.
 */
export function AvisoDeLoteVencido({
  titulo,
  alCorregir,
}: Readonly<{ titulo: string; alCorregir: () => void }>) {
  // «Cargar igual» aparece donde estaba «Registrar»: la misma espera del cobro ignora el segundo toque de un doble toque (nadie leyó el aviso todavía).
  const { esperaAlAbrirElCobro: recienAbierto, abrirElCobro: empezarLaEspera } =
    useAperturaDelCobro(false, sinAccion);
  const empezar = useRef(empezarLaEspera);
  useLayoutEffect(() => {
    empezar.current();
  }, []);
  /** Cierra el aviso y deja el foco en la fecha que dice el título, no en «Registrar». */
  const corregir = () => {
    alCorregir();
    requestAnimationFrame(() => {
      const fechas = [...document.querySelectorAll<HTMLInputElement>('input[name^="loteVence"]')];
      fechas
        .find((c) => c.value !== "" && titulo.includes(c.value.split("-").reverse().join("/")))
        ?.focus();
    });
  };
  return (
    <Superposicion
      abierta
      titulo={titulo}
      proposito="confirmar"
      alCerrar={corregir}
      cerrable
      etiquetaDeCerrar={texto({}, "catalogo.accion.cancelar")}
    >
      <input type="hidden" name="confirmarVencido" value="1" />
      <div className={estilosDeCobrar["cuerpo"]}>
        <p>{texto({}, "stock.lote_vencido.detalle")}</p>
        <div className={estilosDeCobrar["acciones"]}>
          <Boton variante="secundaria" ancho="completo" alTocar={corregir}>
            {texto({}, "stock.lote_vencido.corregir")}
          </Boton>
          <div
            onClickCapture={(e) => {
              if (recienAbierto.current) e.preventDefault();
            }}
          >
            <BotonDeEnvio ancho="completo">{texto({}, "stock.lote_vencido.cargar")}</BotonDeEnvio>
          </div>
        </div>
      </div>
    </Superposicion>
  );
}
