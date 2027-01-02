"use client";

import { useState } from "react";
import { Boton } from "../../componentes/Boton.cliente";
import { Campo } from "../../componentes/Campo";
import { Selector } from "../../componentes/Selector";
import { BotonDeEnvio } from "../../patrones/BotonDeEnvio.cliente";
import {
  FormularioDeAccion,
  type AccionDeFormulario,
} from "../../patrones/FormularioDeAccion.cliente";
import {
  HojaDeAccionConMotivo,
  type ResultadoDeHoja,
} from "../../patrones/HojaDeAccionConMotivo.cliente";
import type { TextosDeConsultas } from "./textos-de-consultas";

type FichaParaElegir = Readonly<{ parteId: string; etiqueta: string; indistinguible: boolean }>;

export type PropsDeAccionesDeLaConsulta = Readonly<{
  estado: "NUEVA" | "EN_SEGUIMIENTO" | "RESERVADA" | "DESCARTADA";
  /** `null`: puede atender; si no, a quién pedirlo. */
  motivoSinAtender: string | null;
  atender: AccionDeFormulario;
  descartar: (previo: ResultadoDeHoja, datos: FormData) => Promise<ResultadoDeHoja>;
  /** `null`: la consulta ya tiene cliente y no se ofrece crear otro. */
  cliente: Readonly<{
    accion: AccionDeFormulario;
    motivoSinPermiso: string | null;
    /** `null`: puede crear una ficha nueva. */
    motivoSinCrear: string | null;
    parecidas: readonly FichaParaElegir[];
  }> | null;
  textos: TextosDeConsultas;
}>;

const NUEVA_FICHA = "NUEVA";

/** Lo que se puede hacer con una consulta. Cada acción manda la versión que se vio (ligada en el servidor). */
export function AccionesDeLaConsulta({
  estado,
  motivoSinAtender,
  atender,
  descartar,
  cliente,
  textos,
}: PropsDeAccionesDeLaConsulta) {
  const [eleccion, setEleccion] = useState("");
  const abierta = estado === "NUEVA" || estado === "EN_SEGUIMIENTO";
  const botonDeEstado = estado === "DESCARTADA" ? textos.retomar : textos.atender;
  const conParecidas = cliente !== null && cliente.parecidas.length > 0;
  const motivoSinCliente =
    cliente === null
      ? null
      : (cliente.motivoSinPermiso ??
        // Sin poder crear y sin ninguna ficha que se pueda elegir, se dice qué permiso falta.
        (cliente.parecidas.some((f) => !f.indistinguible) ? null : cliente.motivoSinCrear));
  const vincula = eleccion !== "" && eleccion !== NUEVA_FICHA;
  const botonDeCliente = vincula ? textos.vincularCliente : textos.crearCliente;
  return (
    <>
      {estado === "NUEVA" || estado === "DESCARTADA" ? (
        motivoSinAtender === null ? (
          <FormularioDeAccion accion={atender}>
            <BotonDeEnvio>{botonDeEstado}</BotonDeEnvio>
          </FormularioDeAccion>
        ) : (
          <Boton deshabilitado motivo={motivoSinAtender}>
            {botonDeEstado}
          </Boton>
        )
      ) : null}
      {cliente === null ? null : motivoSinCliente !== null ? (
        <Boton variante="secundaria" deshabilitado motivo={motivoSinCliente}>
          {textos.crearCliente}
        </Boton>
      ) : (
        <FormularioDeAccion accion={cliente.accion}>
          {conParecidas ? (
            <Selector
              dato="ficha-de-cliente-para-la-consulta"
              etiqueta={textos.hayParecidas}
              nombre="eleccion"
              valor={eleccion}
              alCambiar={setEleccion}
              textoDeElegir={textos.elegirUna}
              opciones={[
                ...cliente.parecidas.map((f) => ({
                  valor: f.parteId,
                  etiqueta: f.etiqueta,
                  apagada: f.indistinguible,
                })),
                ...(cliente.motivoSinCrear === null
                  ? [{ valor: NUEVA_FICHA, etiqueta: textos.fichaNueva }]
                  : []),
              ]}
            />
          ) : null}
          {conParecidas && eleccion === "" ? (
            <Boton variante="secundaria" deshabilitado>
              {botonDeCliente}
            </Boton>
          ) : (
            <BotonDeEnvio variante="secundaria">{botonDeCliente}</BotonDeEnvio>
          )}
        </FormularioDeAccion>
      )}
      {motivoSinAtender !== null ? null : (
        // Montada aunque ya no se ofrezca: así una hoja abierta sigue mostrando por qué se rechazó.
        <HojaDeAccionConMotivo
          accion={descartar}
          inicial={{ estado: "INICIAL" }}
          botonDeAbrir={textos.descartar}
          botonDeConfirmar={textos.descartar}
          titulo={textos.descartar}
          textos={{ cancelar: textos.cancelar, cerrar: textos.cerrar }}
          sinAbrir={!abierta}
          motivoOpcional
          campo={({ valor, alCambiar }) => (
            <Campo
              dato="motivo-del-descarte-de-la-consulta"
              etiqueta={textos.motivo}
              nombre="motivo"
              valor={valor}
              alCambiar={alCambiar}
              autoComplete="off"
              largoMaximo={200}
            />
          )}
        />
      )}
    </>
  );
}
