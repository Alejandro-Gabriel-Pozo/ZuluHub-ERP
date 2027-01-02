"use client";

import { useState, type ReactNode } from "react";
import type { ErrorPublico } from "../../../../../src/capacidades/experiencia/respuesta";
import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import { Campo } from "../../componentes/Campo";
import { Selector } from "../../componentes/Selector";
import { formatearFecha } from "../../patrones/formato-fiscal";
import estilos from "./PantallaDeEmitirFactura.module.css";
import {
  CONCEPTOS,
  conceptoDelPedido,
  conceptoInicial,
  erroresDeFechas,
  esConServicios,
  type Concepto,
  type ConceptoDelPedido,
  type ErrorDeFecha,
} from "./concepto-de-la-factura";

const TEXTO_DEL_CONCEPTO = {
  PRODUCTOS: "fiscal.concepto.productos",
  SERVICIOS: "fiscal.concepto.servicios",
  PRODUCTOS_Y_SERVICIOS: "fiscal.concepto.productos_y_servicios",
} as const;

const TEXTO_DEL_ERROR = {
  FALTA: "fiscal.concepto.faltan_fechas",
  ANIO: "fiscal.concepto.revisar_anio",
  DESDE_POSTERIOR: "fiscal.concepto.desde_posterior",
  VENCIDO: "fiscal.concepto.vencimiento_anterior",
} as const;

/** El servidor rechazó las fechas: ya se frenó lo demás, así que es el vencimiento (pasó la medianoche con la pantalla abierta). */
const CODIGO_DE_FECHAS = "FISCAL_FECHAS_DE_SERVICIO_INVALIDAS";

export type ConceptoDeLaFactura = Readonly<{
  /** El desplegable y, con servicios, el período (paso 2). `null` sin «hoy»: no se ofrece. */
  campos: ReactNode;
  /** Lo que se revisa antes de emitir; `null` con solo productos. */
  resumen: ReactNode;
  rechazadoPorElServidor: boolean;
  /** «Siguiente»: `false` si falta o está al revés alguna fecha (quedan marcadas). */
  validar: () => boolean;
  pedido: ConceptoDelPedido;
}>;

export function useConceptoDeLaFactura({
  hoy,
  rechazo,
  diccionario,
  alCambiar,
}: Readonly<{
  hoy: string | undefined;
  rechazo: ErrorPublico | null;
  diccionario: DiccionarioResuelto;
  alCambiar: () => void;
}>): ConceptoDeLaFactura {
  const [escrito, setEscrito] = useState(() => conceptoInicial(hoy ?? ""));
  const [intento, setIntento] = useState(false);
  const rechazadoPorElServidor = rechazo?.codigo === CODIGO_DE_FECHAS;
  const errores = intento ? erroresDeFechas(escrito, hoy ?? "") : {};
  const avisoDe = (error: ErrorDeFecha | undefined): string | undefined =>
    error === undefined ? undefined : texto(diccionario, TEXTO_DEL_ERROR[error]);
  const cambiar = (cambios: Partial<typeof escrito>): void => {
    setEscrito({ ...escrito, ...cambios });
    alCambiar();
  };
  const fechas = [
    {
      campo: "desde",
      etiqueta: "fiscal.concepto.desde",
      error: errores.desde,
    },
    {
      campo: "hasta",
      etiqueta: "fiscal.concepto.hasta",
      error: errores.hasta,
    },
    {
      campo: "vence",
      etiqueta: "fiscal.concepto.vencimiento",
      error: rechazadoPorElServidor ? ("VENCIDO" as const) : errores.vence,
    },
  ] as const;
  const campo = (indice: 0 | 1 | 2) => {
    const f = fechas[indice];
    return {
      etiqueta: texto(diccionario, f.etiqueta),
      valor: escrito[f.campo],
      error: avisoDe(f.error),
      alCambiar: (valor: string) => {
        cambiar({ [f.campo]: valor });
      },
    };
  };
  const [desde, hasta, vence] = [campo(0), campo(1), campo(2)];

  return {
    rechazadoPorElServidor,
    pedido: conceptoDelPedido(escrito),
    validar() {
      setIntento(true);
      return Object.keys(erroresDeFechas(escrito, hoy ?? "")).length === 0;
    },
    campos:
      hoy === undefined ? null : (
        <>
          <Selector
            dato="concepto-de-factura"
            etiqueta={texto(diccionario, "fiscal.concepto.rotulo")}
            valor={escrito.concepto}
            opciones={CONCEPTOS.map((c) => ({
              valor: c,
              etiqueta: texto(diccionario, TEXTO_DEL_CONCEPTO[c]),
            }))}
            alCambiar={(concepto) => {
              cambiar({ concepto: concepto as Concepto });
            }}
          />
          {esConServicios(escrito) ? (
            <fieldset className={estilos["renglon"]}>
              <legend className={estilos["nombre"]}>
                {texto(diccionario, "fiscal.concepto.periodo")}
              </legend>
              <Campo
                dato="periodo-desde-de-factura"
                tipo="date"
                etiqueta={desde.etiqueta}
                valor={desde.valor}
                error={desde.error}
                alCambiar={desde.alCambiar}
              />
              <Campo
                dato="periodo-hasta-de-factura"
                tipo="date"
                etiqueta={hasta.etiqueta}
                valor={hasta.valor}
                error={hasta.error}
                alCambiar={hasta.alCambiar}
              />
              <Campo
                dato="vencimiento-de-pago-de-factura"
                tipo="date"
                etiqueta={vence.etiqueta}
                valor={vence.valor}
                error={vence.error}
                alCambiar={vence.alCambiar}
              />
            </fieldset>
          ) : null}
        </>
      ),
    resumen: esConServicios(escrito) ? (
      <section
        className={estilos["tarjeta"]}
        aria-label={texto(diccionario, "fiscal.concepto.rotulo")}
      >
        <p className={estilos["rotulo"]}>{texto(diccionario, "fiscal.concepto.rotulo")}</p>
        <p className={estilos["dato"]}>
          {texto(diccionario, TEXTO_DEL_CONCEPTO[escrito.concepto])}
        </p>
        {fechas.map((f) => (
          <p key={f.campo} className={estilos["suave"]}>
            {`${texto(diccionario, f.etiqueta)}: ${formatearFecha(escrito[f.campo])}`}
          </p>
        ))}
      </section>
    ) : null,
  };
}
