"use client";

import { useActionState, useState } from "react";
import type { ErrorPublico } from "../../../../../src/capacidades/experiencia/respuesta";
import { Insignia } from "../../componentes/Insignia";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import {
  ProveedorDeEnvioDeFormulario,
  useEnvioDeFormulario,
} from "../../patrones/EnvioDeFormulario.cliente";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { sinReiniciar } from "../../patrones/sin-reinicio";
import { HojaDelPlato } from "./HojaDelPlato.cliente";
import estilos from "./PantallaDeCartaEnLinea.module.css";
import type { Flecha, PlatosArmados } from "./modelo-de-platos-de-la-carta";

export type AccionesDeUnPlato = Readonly<{
  guardar: AccionDeFormulario;
  ocultar: AccionDeFormulario;
}>;

export type PropsDeListaDePlatos = Readonly<{
  lista: NonNullable<PlatosArmados["lista"]>;
  textos: PlatosArmados["hoja"];
  /** ↑/↓, ya ligada a la sección, la versión de su orden y la lista como se ve; `null` en los sin sección. */
  accionDeMover: AccionDeFormulario | null;
  /** Las acciones de la hoja de cada plato, por id de producto (ligadas al producto, su versión y el estado que piden). */
  accionesDe: Readonly<Record<string, AccionesDeUnPlato>>;
}>;

const SIN_ERROR: Readonly<{ error: ErrorPublico | null }> = { error: null };
const NO_MUEVE: AccionDeFormulario = () => Promise.resolve({ error: null });

/** Una flecha: envía el formulario con su posición en `subir` o `bajar`; mientras se envía ignora el segundo toque (sin `disabled`, para no perder el foco). El glifo es decorativo. */
function BotonDeFlecha({ flecha, glifo }: Readonly<{ flecha: Flecha; glifo: string }>) {
  const enviando = useEnvioDeFormulario();
  return (
    <button
      type="submit"
      className={estilos["flecha"]}
      name={flecha.campo}
      value={flecha.valor}
      aria-label={flecha.etiqueta}
      disabled={flecha.apagada}
      aria-disabled={enviando ? "true" : undefined}
      onClick={(evento) => {
        if (enviando) evento.preventDefault();
      }}
    >
      <span aria-hidden="true">{glifo}</span>
    </button>
  );
}

/**
 * Los platos de una parte de la carta (DEC-CAT-048, maqueta v2): una fila por renglón con la miniatura, el nombre, el precio y «Oculto»; tocar un plato abre su hoja (una familia no abre nada). Las
 * flechas ↑/↓ envían un solo formulario con la posición tocada, sin confirmación (se deshace con otro toque); un error sale debajo con el patrón común y la página se vuelve a pedir. Al final,
 * «Agregar producto» (la pantalla que ya existe). Sin textos propios: todos llegan resueltos.
 */
export function ListaDePlatos({ lista, textos, accionDeMover, accionesDe }: PropsDeListaDePlatos) {
  const [resultado, enviar, enviando] = useActionState(accionDeMover ?? NO_MUEVE, SIN_ERROR);
  const [abierto, setAbierto] = useState<string | null>(null);
  const filaAbierta = lista.filas.find((f) => f.hoja?.productoId === abierto)?.hoja ?? null;
  const accionesAbiertas = abierto === null ? undefined : accionesDe[abierto];
  return (
    <>
      <form action={enviar} onReset={sinReiniciar}>
        <ProveedorDeEnvioDeFormulario value={enviando}>
          <ul className={estilos["platos"]}>
            {lista.filas.map((fila) => {
              const contenido = (
                <>
                  <span className={estilos["miniatura"]}>
                    {fila.miniatura === null ? null : <img src={fila.miniatura} alt="" />}
                  </span>
                  <span className={estilos["datosDelPlato"]}>
                    <span className={estilos["nombreDelPlato"]}>{fila.nombre}</span>
                    {fila.precio === null && fila.oculto === null ? null : (
                      <span className={estilos["precioDelPlato"]}>
                        {fila.precio === null ? null : <span>{fila.precio}</span>}
                        {fila.oculto === null ? null : (
                          <Insignia tono="neutro">{fila.oculto}</Insignia>
                        )}
                      </span>
                    )}
                  </span>
                </>
              );
              const { hoja } = fila;
              return (
                <li
                  key={fila.clave}
                  className={estilos["plato"]}
                  data-oculto={fila.oculto === null ? undefined : "true"}
                >
                  {hoja === null ? (
                    <span className={estilos["tocarPlato"]}>{contenido}</span>
                  ) : (
                    <button
                      type="button"
                      className={estilos["tocarPlato"]}
                      onClick={() => {
                        setAbierto(hoja.productoId);
                      }}
                    >
                      {contenido}
                    </button>
                  )}
                  {fila.flechas === null ? null : (
                    <span className={estilos["flechas"]}>
                      <BotonDeFlecha flecha={fila.flechas.subir} glifo="↑" />
                      <BotonDeFlecha flecha={fila.flechas.bajar} glifo="↓" />
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
          {resultado.error === null ? null : <ErrorDeRespuesta error={resultado.error} />}
        </ProveedorDeEnvioDeFormulario>
      </form>
      {lista.agregar === null ? null : (
        <a className={estilos["secundario"]} href={lista.agregar.href}>
          {lista.agregar.texto}
        </a>
      )}
      {filaAbierta === null || accionesAbiertas === undefined ? null : (
        <HojaDelPlato
          key={filaAbierta.productoId}
          plato={filaAbierta}
          textos={textos}
          accionDeGuardar={accionesAbiertas.guardar}
          accionDeOcultar={accionesAbiertas.ocultar}
          alCerrar={() => {
            setAbierto(null);
          }}
        />
      )}
    </>
  );
}
