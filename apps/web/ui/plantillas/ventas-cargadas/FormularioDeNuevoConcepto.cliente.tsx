"use client";

import { useActionState, useState } from "react";
import type { ErrorPublico } from "../../../../../src/capacidades/experiencia/respuesta";
import { Boton } from "../../componentes/Boton.cliente";
import { Campo } from "../../componentes/Campo";
import { Selector } from "../../componentes/Selector";
import { BotonDeEnvio } from "../../patrones/BotonDeEnvio.cliente";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import { ProveedorDeEnvioDeFormulario } from "../../patrones/EnvioDeFormulario.cliente";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { sinReiniciar } from "../../patrones/sin-reinicio";
import { Pila } from "../../primitivas/Pila";
import {
  ALICUOTAS_DE_UN_CONCEPTO,
  sePuedeGuardarElConcepto,
  type TextosDeVentasCargadas,
} from "./modelo-de-ventas-cargadas";

export type PropsDeFormularioDeNuevoConcepto = Readonly<{
  /** `crearConceptoAccion` con el id de este intento ya ligado (`.bind`): el id es la clave de idempotencia y no viaja en un campo. */
  accion: AccionDeFormulario;
  textos: Pick<
    TextosDeVentasCargadas,
    "conceptoNuevo" | "alicuotaPorDefecto" | "guardar" | "alicuotas"
  >;
}>;

const SIN_ERROR: Readonly<{ error: ErrorPublico | null }> = { error: null };
/** La alícuota con la que arranca el desplegable: la primera de la maqueta (21 %). */
const ALICUOTA_INICIAL = ALICUOTAS_DE_UN_CONCEPTO[0][0];

/**
 * El alta de un concepto: el nombre («Nuevo concepto»), la alícuota por defecto y «Guardar». Repetir el envío no duplica: el id del intento va ligado a la acción y el botón ignora el segundo toque. Un nombre
 * repetido (otra pestaña lo creó antes) vuelve con su aviso, debajo del campo; «Guardar» está apagado con el nombre en blanco. Sin permiso el servidor rechaza y sale el genérico (mostrar no es autorizar).
 */
export function FormularioDeNuevoConcepto({ accion, textos }: PropsDeFormularioDeNuevoConcepto) {
  const [resultado, enviar, enviando] = useActionState(accion, SIN_ERROR);
  const [nombre, setNombre] = useState("");
  const [alicuota, setAlicuota] = useState<string>(ALICUOTA_INICIAL);
  return (
    <form action={enviar} onReset={sinReiniciar}>
      <ProveedorDeEnvioDeFormulario value={enviando}>
        <Pila separacion={3}>
          <Campo
            dato="nombre-del-concepto-de-venta-cargada"
            etiqueta={textos.conceptoNuevo}
            nombre="nombre"
            valor={nombre}
            alCambiar={setNombre}
            autoComplete="off"
          />
          <Selector
            dato="alicuota-por-defecto-del-concepto-de-venta-cargada"
            etiqueta={textos.alicuotaPorDefecto}
            nombre="alicuota"
            valor={alicuota}
            alCambiar={setAlicuota}
            opciones={ALICUOTAS_DE_UN_CONCEPTO.map(([valor]) => ({
              valor,
              etiqueta: textos.alicuotas[valor] ?? valor,
            }))}
          />
          {resultado.error === null ? null : <ErrorDeRespuesta error={resultado.error} />}
          {sePuedeGuardarElConcepto(nombre) ? (
            <BotonDeEnvio>{textos.guardar}</BotonDeEnvio>
          ) : (
            <Boton deshabilitado>{textos.guardar}</Boton>
          )}
        </Pila>
      </ProveedorDeEnvioDeFormulario>
    </form>
  );
}
