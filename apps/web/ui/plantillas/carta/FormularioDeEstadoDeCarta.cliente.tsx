"use client";

import { useActionState, useEffect, useId, useRef, useState } from "react";
import type { ErrorPublico } from "../../../../../src/capacidades/experiencia/respuesta";
import { Boton } from "../../componentes/Boton.cliente";
import { BotonDeEnvio } from "../../patrones/BotonDeEnvio.cliente";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import { ProveedorDeEnvioDeFormulario } from "../../patrones/EnvioDeFormulario.cliente";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { Superposicion } from "../../patrones/Superposicion";
import { Pila } from "../../primitivas/Pila";
import { sinReiniciar } from "../../patrones/sin-reinicio";

export type PropsDeFormularioDeEstadoDeCarta = Readonly<{
  /** «Poner en línea» o «Sacar de línea», ya resuelto: el botón que abre la confirmación y el que confirma. */
  texto: string;
  /** La acción de servidor, ligada a la carta, su versión y el estado que pide (`estadoDeLaCartaAccion`). */
  accion: AccionDeFormulario;
  /** Si la persona puede (o la carta no tiene productos que salgan): si no, el botón sale apagado y no abre nada (solo una ayuda: el guard decide). */
  apagado: boolean;
  /** Sacar de línea: confirma en rojo. */
  peligro: boolean;
  /** Los textos de la confirmación, ya resueltos (DEC-CAT-047). */
  confirmacion: Readonly<{
    titulo: string;
    aviso: string | null;
    cancelar: string;
    cerrar: string;
  }>;
}>;

const SIN_ERROR: Readonly<{ error: ErrorPublico | null }> = { error: null };

/**
 * «Poner en línea» / «Sacar de línea» (DEC-CAT-047, maqueta «Carta en línea con secciones» v2): el botón (secundario: el pleno de la pantalla es «Guardar») abre una confirmación (`Superposicion` de propósito `confirmar`, como `HojaDeDejarDeUsar`)
 * con «Cancelar» y el mismo verbo; un toque equivocado ya no saca la carta de línea. «Cancelar», Escape o cerrar no envían nada y el foco vuelve al botón. La acción pide un ESTADO, no alterna: el
 * segundo toque (o un reintento) es éxito sin escribir, y el botón de confirmar ignora el segundo toque mientras envía. Si salió bien la hoja se cierra (la página ya volvió a leerse); si no, el
 * error ya traducido queda en la hoja.
 */
export function FormularioDeEstadoDeCarta({
  texto,
  accion,
  apagado,
  peligro,
  confirmacion,
}: PropsDeFormularioDeEstadoDeCarta) {
  const [abierta, setAbierta] = useState(false);
  const [resultado, enviar, enviando] = useActionState(accion, SIN_ERROR);
  const idDelAviso = useId();
  const envolturaDelBoton = useRef<HTMLSpanElement>(null);
  const estabaAbierta = useRef(false);
  const estabaEnviando = useRef(false);

  // Terminó un envío sin error: la carta ya cambió de estado y la hoja se cierra.
  useEffect(() => {
    if (estabaEnviando.current && !enviando && resultado.error === null) setAbierta(false);
    estabaEnviando.current = enviando;
  }, [enviando, resultado]);
  // Al cerrarse, el foco vuelve al botón que la abrió. `Superposicion` lo restaura al elemento activo de entonces, que en Safari no es el botón (tocar un botón no le da el foco): se fija acá,
  // como en `HojaDeAccionConMotivo`.
  useEffect(() => {
    if (estabaAbierta.current && !abierta) {
      envolturaDelBoton.current?.querySelector("button")?.focus();
    }
    estabaAbierta.current = abierta;
  }, [abierta]);

  const cerrar = (): void => {
    setAbierta(false);
  };

  return (
    <>
      <span ref={envolturaDelBoton}>
        {apagado ? (
          <Boton variante="secundaria" deshabilitado>
            {texto}
          </Boton>
        ) : (
          <Boton
            variante="secundaria"
            alTocar={() => {
              setAbierta(true);
            }}
          >
            {texto}
          </Boton>
        )}
      </span>
      <Superposicion
        abierta={abierta}
        proposito="confirmar"
        titulo={confirmacion.titulo}
        alCerrar={cerrar}
        cerrable={!enviando}
        etiquetaDeCerrar={confirmacion.cerrar}
        {...(confirmacion.aviso === null ? {} : { idDeLaDescripcion: idDelAviso })}
      >
        <form action={enviar} onReset={sinReiniciar}>
          <ProveedorDeEnvioDeFormulario value={enviando}>
            <Pila separacion={3}>
              {confirmacion.aviso === null ? null : <p id={idDelAviso}>{confirmacion.aviso}</p>}
              {resultado.error === null ? null : <ErrorDeRespuesta error={resultado.error} />}
              <Boton
                variante="secundaria"
                ancho="completo"
                deshabilitado={enviando}
                alTocar={cerrar}
              >
                {confirmacion.cancelar}
              </Boton>
              <BotonDeEnvio ancho="completo" variante={peligro ? "peligro" : "primaria"}>
                {texto}
              </BotonDeEnvio>
            </Pila>
          </ProveedorDeEnvioDeFormulario>
        </form>
      </Superposicion>
    </>
  );
}
