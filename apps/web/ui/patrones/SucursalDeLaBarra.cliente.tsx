"use client";

import { useActionState, useEffect, useId, useRef, useState } from "react";
import { Icono } from "../iconos/Icono";
import type { DiccionarioResuelto } from "../../../../src/capacidades/vocabulario/vocabulario";
import { ErrorDeRespuesta } from "./ErrorDeRespuesta";
import type { AccionDeFormulario } from "./FormularioDeAccion.cliente";
import type { SucursalDeLaBarraArmada } from "./modelo-de-sucursal-de-la-barra";
import { sinReiniciar } from "./sin-reinicio";
import estilos from "./SucursalDeLaBarra.module.css";

export type PropsDeSucursalDeLaBarra = Readonly<{
  sucursal: SucursalDeLaBarraArmada;
  /** La acción del servidor que guarda la sucursal y vuelve a donde se estaba (valida que sea una de las que la persona puede elegir). */
  accion: AccionDeFormulario;
  diccionario?: DiccionarioResuelto;
}>;

const SIN_ERROR = { error: null } as const;

/**
 * La sucursal con la que se trabaja, SIEMPRE a la vista en la barra de arriba (dueño, 02/12/2026): con una sola es solo el nombre; con varias, un botón que abre la lista y elegir una la
 * aplica en un toque; sin elegir, el botón pide elegir (nunca «todas»). La elección la guarda y la valida el SERVIDOR (la misma acción de «Elegir sucursal»): esto solo muestra y pide el cambio.
 * La dirección de la pantalla actual viaja en un campo oculto y el servidor la contrasta con las pantallas conocidas antes de volver. Se cierra al elegir, tocando afuera o con Esc.
 */
export function SucursalDeLaBarra({ sucursal, accion, diccionario }: PropsDeSucursalDeLaBarra) {
  const [abierta, setAbierta] = useState(false);
  const [resultado, enviar] = useActionState(accion, SIN_ERROR);
  // La dirección de la pantalla actual, tomada al abrir la hoja (no se importa nada de Next: el armazón se prueba sin él). El servidor la contrasta antes de volver.
  const [ruta, setRuta] = useState("/");
  const boton = useRef<HTMLButtonElement>(null);
  const hoja = useRef<HTMLDivElement>(null);
  const idDeLaHoja = useId();

  useEffect(() => {
    if (!abierta) return undefined;
    // Al abrir, el foco va a la sucursal actual (o a la primera): el teclado y el lector de pantalla empiezan dentro de la lista.
    (
      hoja.current?.querySelector<HTMLElement>('[aria-current="true"]') ??
      hoja.current?.querySelector<HTMLElement>("button")
    )?.focus();
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setAbierta(false);
      boton.current?.focus();
    };
    document.addEventListener("keydown", alTeclear);
    return () => {
      document.removeEventListener("keydown", alTeclear);
    };
  }, [abierta]);

  const nombre = (
    <>
      <Icono clave="empresa" tamano="medio" decorativo />
      <span className={estilos["nombre"]}>{sucursal.actual ?? sucursal.elegir}</span>
    </>
  );

  if (sucursal.modo === "una") {
    return (
      <div className={estilos["raiz"]}>
        <span className={estilos["rotulo"]}>{sucursal.rotulo}:</span>
        <span className={estilos["fija"]}>{nombre}</span>
      </div>
    );
  }
  return (
    <div className={estilos["raiz"]}>
      {sucursal.modo === "sin-elegir" ? null : (
        <span className={estilos["rotulo"]}>{sucursal.rotulo}:</span>
      )}
      <button
        ref={boton}
        type="button"
        className={`${estilos["boton"] ?? ""} ${sucursal.modo === "sin-elegir" ? (estilos["sinElegir"] ?? "") : ""}`}
        aria-haspopup="dialog"
        aria-expanded={abierta}
        aria-controls={abierta ? idDeLaHoja : undefined}
        onClick={() => {
          setRuta(window.location.pathname);
          setAbierta((v) => !v);
        }}
      >
        {nombre}
        <Icono clave="desplegar" tamano="medio" decorativo />
      </button>
      {abierta ? (
        <>
          <button
            type="button"
            className={estilos["velo"]}
            tabIndex={-1}
            aria-hidden="true"
            onClick={() => {
              setAbierta(false);
            }}
          />
          <div
            ref={hoja}
            id={idDeLaHoja}
            className={estilos["hoja"]}
            role="dialog"
            aria-label={sucursal.elegir}
          >
            <form action={enviar} onReset={sinReiniciar}>
              <input type="hidden" name="volverA" value={ruta} />
              <p className={estilos["titulo"]}>
                {sucursal.actual === null ? sucursal.elegir : sucursal.rotulo}
              </p>
              <ul className={estilos["lista"]}>
                {sucursal.opciones.map((o) => (
                  <li key={o.id}>
                    <button
                      type="submit"
                      name="sucursalId"
                      value={o.id}
                      className={estilos["opcion"]}
                      aria-current={o.actual ? "true" : undefined}
                    >
                      <span>{o.etiqueta}</span>
                      {o.actual ? <Icono clave="elegido" tamano="medio" decorativo /> : null}
                    </button>
                  </li>
                ))}
              </ul>
              {resultado.error === null ? null : (
                <ErrorDeRespuesta
                  error={resultado.error}
                  {...(diccionario === undefined ? {} : { diccionario })}
                />
              )}
            </form>
          </div>
        </>
      ) : null}
    </div>
  );
}
