"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { leerDireccionPegada } from "../../../../../src/capacidades/activos/direccion-externa";
import type { ErrorPublico } from "../../../../../src/capacidades/experiencia/respuesta";
import { Boton } from "../../componentes/Boton.cliente";
import { Campo } from "../../componentes/Campo";
import { Casilla } from "../../componentes/Casilla";
import { BotonDeEnvio } from "../../patrones/BotonDeEnvio.cliente";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import { ProveedorDeEnvioDeFormulario } from "../../patrones/EnvioDeFormulario.cliente";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { Superposicion } from "../../patrones/Superposicion";
import { sinReiniciar } from "../../patrones/sin-reinicio";
import { Pila } from "../../primitivas/Pila";
import estilos from "./PantallaDeCartaEnLinea.module.css";
import type { PlatoDeLaHoja, TextosDeLaHoja } from "./modelo-de-platos-de-la-carta";

export type PropsDeHojaDelPlato = Readonly<{
  plato: PlatoDeLaHoja;
  textos: TextosDeLaHoja;
  /** «Guardar»: ya ligada al producto y a su versión (`guardarLaFotoDelPlatoAccion`). */
  accionDeGuardar: AccionDeFormulario;
  /** «Ocultar» o «Volver a mostrar»: ya ligada al producto y al estado que pide (`ocultarOMostrarElPlatoAccion`). */
  accionDeOcultar: AccionDeFormulario;
  alCerrar: () => void;
}>;

const SIN_ERROR: Readonly<{ error: ErrorPublico | null }> = { error: null };

/** Cierra la hoja cuando un envío termina sin error (la página ya volvió a leerse). */
function useCerrarAlTerminar(
  enviando: boolean,
  resultado: Readonly<{ error: ErrorPublico | null }>,
  cerrar: () => void,
) {
  const estabaEnviando = useRef(false);
  useEffect(() => {
    if (estabaEnviando.current && !enviando && resultado.error === null) cerrar();
    estabaEnviando.current = enviando;
  }, [enviando, resultado, cerrar]);
}

/**
 * La hoja de un plato (DEC-CAT-048, maqueta v2): la foto grande, los campos de la foto de la ficha (DEC-CAT-044: «Dirección de la imagen», «Quitar», «Mostrar en la carta»), «Ocultar» o «Volver a
 * mostrar», «Guardar» y «Cancelar». Ocultar no pide confirmación (se deshace con otro toque) y cierra la hoja al terminar; «Guardar» manda la foto y «Mostrar en la carta» igual que la ficha (la casilla
 * no viaja como nativa: se manda siempre que hay una foto, como «true» o «false»). Cancelar, Escape o cerrar no envían nada. Un error queda en la hoja. Sin textos propios: todos llegan resueltos.
 */
export function HojaDelPlato({
  plato,
  textos,
  accionDeGuardar,
  accionDeOcultar,
  alCerrar,
}: PropsDeHojaDelPlato) {
  const [foto, setFoto] = useState(plato.foto);
  const [fotoVisible, setFotoVisible] = useState(plato.fotoVisible);
  const [guardado, guardar, guardando] = useActionState(accionDeGuardar, SIN_ERROR);
  const [ocultado, ocultar, ocultando] = useActionState(accionDeOcultar, SIN_ERROR);
  useCerrarAlTerminar(guardando, guardado, alCerrar);
  useCerrarAlTerminar(ocultando, ocultado, alCerrar);
  const enviando = guardando || ocultando;
  const malEscrita = foto.trim() !== "" && !leerDireccionPegada(foto).ok;
  const enviarLaFoto = (datos: FormData): void => {
    datos.set("foto", foto);
    if (foto.trim() !== "") datos.set("fotoVisible", fotoVisible ? "true" : "false");
    guardar(datos);
  };
  return (
    <Superposicion
      abierta
      proposito="editar"
      titulo={plato.nombre}
      alCerrar={alCerrar}
      cerrable={!enviando}
      etiquetaDeCerrar={textos.cerrar}
    >
      <Pila separacion={3}>
        {plato.miniatura === null ? null : (
          <img className={estilos["fotoGrande"]} src={plato.miniatura} alt="" />
        )}
        <form action={enviarLaFoto} onReset={sinReiniciar}>
          <ProveedorDeEnvioDeFormulario value={guardando}>
            <Pila separacion={3}>
              <Campo
                dato="foto-de-producto"
                etiqueta={textos.direccion}
                nombre="fotoCampo"
                valor={foto}
                alCambiar={setFoto}
                autoComplete="off"
                autoCapitalize="off"
                error={malEscrita ? textos.direccionNoSirve : undefined}
              />
              {foto === "" ? null : (
                <>
                  <Boton
                    variante="secundaria"
                    alTocar={() => {
                      setFoto("");
                      setFotoVisible(true);
                    }}
                  >
                    {textos.quitar}
                  </Boton>
                  <Casilla
                    dato="foto-visible-de-producto"
                    etiqueta={textos.mostrarEnLaCarta}
                    nombre="fotoVisibleCasilla"
                    marcada={fotoVisible}
                    alCambiar={setFotoVisible}
                  />
                </>
              )}
              {guardado.error === null ? null : <ErrorDeRespuesta error={guardado.error} />}
              {malEscrita ? null : <BotonDeEnvio ancho="completo">{textos.guardar}</BotonDeEnvio>}
            </Pila>
          </ProveedorDeEnvioDeFormulario>
        </form>
        <form action={ocultar} onReset={sinReiniciar}>
          <ProveedorDeEnvioDeFormulario value={ocultando}>
            <Pila separacion={3}>
              {ocultado.error === null ? null : <ErrorDeRespuesta error={ocultado.error} />}
              <BotonDeEnvio ancho="completo" variante="secundaria">
                {plato.oculto ? textos.volverAMostrar : textos.ocultar}
              </BotonDeEnvio>
            </Pila>
          </ProveedorDeEnvioDeFormulario>
        </form>
        <Boton variante="secundaria" ancho="completo" deshabilitado={enviando} alTocar={alCerrar}>
          {textos.cancelar}
        </Boton>
      </Pila>
    </Superposicion>
  );
}
