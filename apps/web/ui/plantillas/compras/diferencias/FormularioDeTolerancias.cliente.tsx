"use client";

import { useActionState, useEffect, useState } from "react";
import type { ErrorPublico } from "../../../../../../src/capacidades/experiencia/respuesta";
import { REGLA_DE_CANTIDAD } from "../../../../../../src/capacidades/experiencia/reglas-de-cantidad";
import { CampoImporte } from "../../../componentes/CampoImporte";
import { CampoNumero } from "../../../componentes/CampoNumero";
import { BotonDeEnvio } from "../../../patrones/BotonDeEnvio.cliente";
import { ProveedorDeEnvioDeFormulario } from "../../../patrones/EnvioDeFormulario.cliente";
import { ErrorDeRespuesta } from "../../../patrones/ErrorDeRespuesta";
import { sinReiniciar } from "../../../patrones/sin-reinicio";
import { Pila } from "../../../primitivas/Pila";
import type { TextosDeTolerancias } from "./textos-de-tolerancias";

export type ResultadoDeGuardar =
  | Readonly<{ estado: "INICIAL" }>
  | Readonly<{ estado: "HECHO"; ruta: string }>
  | Readonly<{ estado: "ERROR"; error: ErrorPublico }>;

type Props = Readonly<{
  accion: (previo: ResultadoDeGuardar, datos: FormData) => Promise<ResultadoDeGuardar>;
  /** Lo que rige hoy y la versión que la persona ve; `""` = sin tolerancia. */
  inicial: Readonly<{
    version: number;
    cantidad: string;
    precio: string;
    importe: string;
    recepcion: string;
  }>;
  textos: TextosDeTolerancias;
}>;

const SIN_ENVIAR: ResultadoDeGuardar = { estado: "INICIAL" };

/** «0.5000» se muestra como «0,5»: los ceros de más de un porcentaje no dicen nada. */
const sinCerosDeMas = (valor: string): string =>
  valor.includes(".") ? valor.replace(/0+$/, "").replace(/\.$/, "") : valor;

/** Las cuatro tolerancias juntas. Guarda con la versión que se vio: si otra persona cambió antes, el servidor lo rechaza y hay que volver a entrar. */
export function FormularioDeTolerancias({ accion, inicial, textos }: Props) {
  const [cantidad, setCantidad] = useState(sinCerosDeMas(inicial.cantidad));
  const [precio, setPrecio] = useState(sinCerosDeMas(inicial.precio));
  const [importe, setImporte] = useState(inicial.importe);
  const [recepcion, setRecepcion] = useState(sinCerosDeMas(inicial.recepcion));
  const [resultado, enviar, enviando] = useActionState(accion, SIN_ENVIAR);
  const ruta = resultado.estado === "HECHO" ? resultado.ruta : null;
  useEffect(() => {
    if (ruta !== null) window.location.assign(ruta);
  }, [ruta]);
  return (
    <form action={enviar} onReset={sinReiniciar}>
      <ProveedorDeEnvioDeFormulario value={enviando || ruta !== null}>
        <Pila separacion={3}>
          <input type="hidden" name="version" value={String(inicial.version)} />
          <CampoNumero
            dato="tolerancia-de-cantidad"
            etiqueta={textos.cantidad}
            nombre="cantidad"
            valor={cantidad}
            alCambiar={setCantidad}
            regla={REGLA_DE_CANTIDAD}
          />
          <CampoNumero
            dato="tolerancia-de-precio"
            etiqueta={textos.precio}
            nombre="precio"
            valor={precio}
            alCambiar={setPrecio}
            regla={REGLA_DE_CANTIDAD}
          />
          <CampoImporte
            dato="tolerancia-de-importe"
            etiqueta={textos.importe}
            nombre="importe"
            valor={importe}
            alCambiar={setImporte}
          />
          <CampoNumero
            dato="tolerancia-de-recepcion"
            etiqueta={textos.recepcion}
            nombre="recepcion"
            valor={recepcion}
            alCambiar={setRecepcion}
            regla={REGLA_DE_CANTIDAD}
          />
          {resultado.estado === "ERROR" ? <ErrorDeRespuesta error={resultado.error} /> : null}
          <BotonDeEnvio>{textos.guardar}</BotonDeEnvio>
        </Pila>
      </ProveedorDeEnvioDeFormulario>
    </form>
  );
}
