"use client";

import { useActionState, useState, type ReactNode } from "react";
import type { ErrorPublico } from "../../../../../src/capacidades/experiencia/respuesta";
import { Boton } from "../../componentes/Boton.cliente";
import { BotonDeEnvio } from "../../patrones/BotonDeEnvio.cliente";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import { ProveedorDeEnvioDeFormulario } from "../../patrones/EnvioDeFormulario.cliente";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { Superposicion } from "../../patrones/Superposicion";
import { sinReiniciar } from "../../patrones/sin-reinicio";
import { Pila } from "../../primitivas/Pila";
import estilos from "./Reservas.module.css";

type Resultado = Readonly<{ error: ErrorPublico | null }>;
const SIN_ERROR: Resultado = { error: null };

export type PropsDeVentanaDeReservas = Readonly<{
  /** El texto del botón que abre la ventana («Agregar habitación», «Editar tipo»…). */
  abrir: string;
  /** El botón que abre: primario solo para «Agregar…». */
  varianteDeAbrir?: "primaria" | "secundaria" | "peligro";
  /** El título de la ventana («Cambiar de tipo · Doble 3»). */
  titulo: string;
  /** La acción de servidor ya ligada (clave de creación, o id y versión). */
  accion: AccionDeFormulario;
  /** El botón que envía («Guardar», «Dar de baja», «Reactivar») y su aspecto. */
  confirmar: string;
  varianteDeConfirmar?: "primaria" | "peligro";
  cancelar: string;
  cerrar: string;
  /** Si ya están los datos para enviar; si no, el botón que envía sale apagado (el servidor vuelve a decidir). */
  completo: boolean;
  children: ReactNode;
}>;

/**
 * Una ventana de las pantallas de Reservas (maqueta aprobada, DEC-RES-030): un botón que abre una `Superposicion` con el formulario, «Cancelar» y el botón que envía. Mientras corre no se
 * cierra ni se vuelve a enviar (un doble clic es un envío; y, aunque llegara el segundo, la clave de creación o la versión ligadas por la página lo vuelven inocuo). Si el servidor rechaza,
 * el error sale dentro y la ventana sigue abierta con lo escrito. Si sale bien, se cierra: la página vuelve a pedir la lista (el servidor revalida) con las versiones nuevas.
 */
export function VentanaDeReservas({
  abrir,
  varianteDeAbrir = "secundaria",
  titulo,
  accion,
  confirmar,
  varianteDeConfirmar = "primaria",
  cancelar,
  cerrar,
  completo,
  children,
}: PropsDeVentanaDeReservas) {
  const [resultado, enviar, enviando] = useActionState(accion, SIN_ERROR);
  // El resultado que había al abrir: la ventana queda abierta hasta que llega OTRO resultado sin error (el envío salió bien). Se deriva en vez de cerrarla desde un efecto.
  const [abiertaCon, setAbiertaCon] = useState<Resultado | null>(null);
  const abierta = abiertaCon !== null && (resultado === abiertaCon || resultado.error !== null);
  const setAbierta = (abrirla: boolean): void => setAbiertaCon(abrirla ? resultado : null);
  return (
    <>
      <Boton variante={varianteDeAbrir} alTocar={() => setAbierta(true)}>
        {abrir}
      </Boton>
      <Superposicion
        abierta={abierta}
        titulo={titulo}
        proposito="editar"
        alCerrar={() => setAbierta(false)}
        cerrable={!enviando}
        etiquetaDeCerrar={cerrar}
      >
        <form action={enviar} onReset={sinReiniciar}>
          <ProveedorDeEnvioDeFormulario value={enviando}>
            <Pila separacion={3}>
              {resultado.error === null ? null : <ErrorDeRespuesta error={resultado.error} />}
              {children}
              <div className={estilos["acciones"]}>
                {completo ? (
                  <BotonDeEnvio variante={varianteDeConfirmar}>{confirmar}</BotonDeEnvio>
                ) : (
                  <Boton variante={varianteDeConfirmar} deshabilitado>
                    {confirmar}
                  </Boton>
                )}
                <Boton
                  variante="secundaria"
                  deshabilitado={enviando}
                  alTocar={() => setAbierta(false)}
                >
                  {cancelar}
                </Boton>
              </div>
            </Pila>
          </ProveedorDeEnvioDeFormulario>
        </form>
      </Superposicion>
    </>
  );
}
