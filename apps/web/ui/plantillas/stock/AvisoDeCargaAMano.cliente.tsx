"use client";

import { useLayoutEffect, useRef } from "react";
import {
  CLAVES_DE_ERRORES_DE_STOCK,
  type CodigoDeStock,
} from "../../../../../src/capacidades/experiencia/respuesta-de-stock";
import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import { Boton } from "../../componentes/Boton.cliente";
import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";
import { BotonDeEnvio } from "../../patrones/BotonDeEnvio.cliente";
import { Superposicion } from "../../patrones/Superposicion";
import estilosDeCobrar from "../cobrar/Cobrar.module.css";
import { useAperturaDelCobro } from "../venta/useAperturaDelCobro.cliente";

const sinAccion = () => undefined;

/** Los campos con los que la persona confirma; el formulario los recuerda y los manda en este envío y en los que siguen. */
export const CONFIRMACIONES_DE_CARGA = ["confirmarFecha", "confirmarParecida"] as const;
type Confirmacion = (typeof CONFIRMACIONES_DE_CARGA)[number] | "confirmarVencido";

export type AvisoDeCarga = Readonly<{
  titulo: string;
  confirmacion: Confirmacion;
}>;

export type TextosDeAvisoDeCarga = Readonly<{
  /** La segunda línea: «…ya suman solos» en la parecida, o lo que le pasa al lote corregido. */
  detalleDelAviso: string;
  corregirLaFecha: string;
  confirmar: string;
  accesos: readonly Readonly<{ href: string; etiqueta: string }>[];
}>;

const CONFIRMACION_DE: Partial<Record<CodigoDeStock, AvisoDeCarga["confirmacion"]>> = {
  STOCK_FECHA_PASADA_AVISA: "confirmarFecha",
  STOCK_CONTEO_POSTERIOR_AVISA: "confirmarFecha",
  STOCK_ENTRADA_PARECIDA_AVISA: "confirmarParecida",
};

/** El aviso si la respuesta es uno de la carga a mano (fecha pasada o entrada parecida); `null` si no. */
export function avisoDeLaCarga(
  error:
    Readonly<{ codigo: string; parametros?: Readonly<Record<string, string>> }> | null | undefined,
): AvisoDeCarga | null {
  if (!error || !Object.hasOwn(CONFIRMACION_DE, error.codigo)) return null;
  const codigo = error.codigo as CodigoDeStock;
  return {
    titulo: texto({}, CLAVES_DE_ERRORES_DE_STOCK[codigo], error.parametros ?? {}),
    confirmacion: CONFIRMACION_DE[codigo] as AvisoDeCarga["confirmacion"],
  };
}

/**
 * Fecha pasada (DEC-STK-042), entrada parecida (DEC-STK-036) o un lote que se corrige a vencido (DEC-STK-039): va DENTRO del formulario. Confirmar reenvía el mismo formulario (la misma clave: no duplica); cerrar no manda nada.
 */
export function AvisoDeCargaAMano({
  aviso,
  textos,
  alCerrar,
  alConfirmar,
  campoDeFecha = "fecha",
}: Readonly<{
  aviso: AvisoDeCarga;
  textos: TextosDeAvisoDeCarga;
  alCerrar: () => void;
  /** Se llama al tocar el botón de confirmar, ANTES de que el formulario se envíe. */
  alConfirmar: () => void;
  /** El `name` del campo de fecha al que vuelve el foco con «Corregir la fecha». */
  campoDeFecha?: string;
}>) {
  // El botón de confirmar aparece donde estaba «Registrar»: la misma espera del cobro ignora el segundo toque de un doble toque (nadie leyó el aviso todavía).
  const { esperaAlAbrirElCobro: recienAbierto, abrirElCobro: empezarLaEspera } =
    useAperturaDelCobro(false, sinAccion);
  const empezar = useRef(empezarLaEspera);
  useLayoutEffect(() => {
    empezar.current();
  }, []);
  const esParecida = aviso.confirmacion === "confirmarParecida";
  const conDetalle = esParecida || aviso.confirmacion === "confirmarVencido";
  /** Cierra y, si era por la fecha, deja el foco en ella y no en el botón de guardar. */
  const volver = () => {
    alCerrar();
    if (!esParecida) {
      requestAnimationFrame(() => {
        document.querySelector<HTMLInputElement>(`input[name="${campoDeFecha}"]`)?.focus();
      });
    }
  };
  return (
    <Superposicion
      abierta
      titulo={aviso.titulo}
      proposito="confirmar"
      alCerrar={volver}
      cerrable
      etiquetaDeCerrar={texto({}, "catalogo.accion.cancelar")}
    >
      <div className={estilosDeCobrar["cuerpo"]}>
        {conDetalle ? (
          <>
            <p>{textos.detalleDelAviso}</p>
            <div className={estilosDeCobrar["acciones"]}>
              {textos.accesos.map((a) => (
                <EnlaceDeAccion key={a.href} href={a.href} variante="secundaria">
                  {a.etiqueta}
                </EnlaceDeAccion>
              ))}
            </div>
          </>
        ) : null}
        <div className={estilosDeCobrar["acciones"]}>
          <Boton variante="secundaria" ancho="completo" alTocar={volver}>
            {esParecida ? texto({}, "catalogo.accion.cancelar") : textos.corregirLaFecha}
          </Boton>
          <div
            onClickCapture={(e) => {
              if (recienAbierto.current) e.preventDefault();
              else alConfirmar();
            }}
          >
            <BotonDeEnvio ancho="completo">{textos.confirmar}</BotonDeEnvio>
          </div>
        </div>
      </div>
    </Superposicion>
  );
}
