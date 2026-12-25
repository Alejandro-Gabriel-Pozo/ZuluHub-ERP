"use client";

import { useEffect, useId, useRef, useState, type MouseEvent } from "react";
import { Icono } from "../iconos/Icono";
import type { ClaveDeIcono } from "../iconos/catalogo";
import estilos from "./MenuLateral.module.css";

/** Una pantalla dentro de un área. */
type EnlaceDeHoja = Readonly<{
  etiqueta: string;
  href: string;
  actual?: boolean;
}>;

/** Un grupo del área: con título, o sin él (sus enlaces van solos, separados del grupo de arriba por la línea) si `etiqueta` es `null`. */
type GrupoDeHoja = Readonly<{
  etiqueta: string | null;
  enlaces: readonly EnlaceDeHoja[];
}>;

export type DestinoDeOperacion = Readonly<{
  /** El texto del destino, ya resuelto. Siempre se ve: el ícono solo no alcanza. */
  etiqueta: string;
  icono: ClaveDeIcono;
  href: string;
  /** El destino actual (`aria-current="page"`). */
  actual?: boolean;
  /** Si el destino reúne varias pantallas es un ÁREA: un botón que abre sus grupos (de a una por vez) en vez de ir a una sola pantalla. */
  hoja?: readonly GrupoDeHoja[];
}>;

export type PropsDeMenuLateral = Readonly<{
  /** El nombre accesible del botón que abre el menú y del menú mismo («Navegación principal»), ya resuelto. */
  etiquetaDeNavegacion: string;
  /** Las entradas, en orden. La última, si no es un área, es la fija (Cuenta): queda separada al pie. */
  destinos: readonly DestinoDeOperacion[];
}>;

/** El área que tiene la pantalla actual: la que se abre sola al cargar. */
function areaDeLaPantalla(destinos: readonly DestinoDeOperacion[]): string | null {
  return destinos.find((d) => d.hoja !== undefined && d.actual === true)?.href ?? null;
}

/**
 * El menú lateral de la aplicación (maqueta «Menú», variante A; dueño, 11/12/2026): un único botón en la cabecera lo abre y lo cierra; adentro, las áreas se abren DE A UNA (abrir una
 * cierra la otra), cada grupo lleva su título y una línea que lo separa del anterior, la pantalla actual queda marcada y su área abre sola al cargar.
 * Todo el estado vive acá, en un solo lugar: `abierto` (el menú) y `area` (cuál área está abierta, una sola o ninguna). Un doble clic cuenta como uno (el segundo toque de un
 * doble clic no revierte al primero) y no hay animaciones: lo que se ve es siempre el estado real. La elección de a dónde ir y el permiso los resuelve el servidor, que arma los
 * destinos con la misma regla de siempre: esto solo los presenta.
 * Previene: los `<details>` independientes de la barra inferior, que dejaban abiertas varias áreas a la vez, una tapando a la otra (tocar la de abajo cerraba una hoja invisible y
 * parecía que el menú se había trabado).
 */
export function MenuLateral({ etiquetaDeNavegacion, destinos }: PropsDeMenuLateral) {
  const inicial = areaDeLaPantalla(destinos);
  const [abierto, setAbierto] = useState(false);
  const [area, setArea] = useState<string | null>(inicial);
  // El área de la pantalla actual manda: si la pantalla cambia (navegación sin recargar), el menú se cierra y abre la suya, sin quedar desfasado de la ruta.
  const [areaVista, setAreaVista] = useState<string | null>(inicial);
  if (areaVista !== inicial) {
    setAreaVista(inicial);
    setArea(inicial);
    setAbierto(false);
  }
  const boton = useRef<HTMLButtonElement>(null);
  const idDelMenu = useId();

  useEffect(() => {
    // Al volver con «atrás» la página puede salir del caché ya armada: que no reaparezca con el menú abierto tapando la pantalla.
    const alMostrar = (e: PageTransitionEvent) => {
      if (e.persisted) setAbierto(false);
    };
    window.addEventListener("pageshow", alMostrar);
    return () => {
      window.removeEventListener("pageshow", alMostrar);
    };
  }, []);

  useEffect(() => {
    if (!abierto) return undefined;
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setAbierto(false);
      boton.current?.focus();
    };
    // Tocar una entrada cierra el menú ya: si algo frena la salida (el aviso de datos sin guardar), no queda tapando la pantalla. En `window` y en captura: antes que quien frene el toque.
    const alTocar = (e: globalThis.MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      if (!(e.target instanceof Element)) return;
      if (e.target.closest(`[id="${idDelMenu}"] a[href]`) === null) return;
      boton.current?.focus();
      setAbierto(false);
    };
    document.addEventListener("keydown", alTeclear);
    window.addEventListener("click", alTocar, true);
    return () => {
      document.removeEventListener("keydown", alTeclear);
      window.removeEventListener("click", alTocar, true);
    };
  }, [abierto, idDelMenu]);

  // El segundo clic de un doble clic (`detail` > 1) no hace nada: sin esto, tocar dos veces seguidas abre y cierra, y parece que no pasó nada.
  const unaSolaVez = (e: MouseEvent<HTMLButtonElement>): boolean => e.detail <= 1;

  return (
    <>
      <span className={estilos["lugarDelBoton"]}>
        <button
          ref={boton}
          type="button"
          className={estilos["boton"]}
          aria-label={etiquetaDeNavegacion}
          aria-expanded={abierto}
          aria-controls={idDelMenu}
          onClick={(e) => {
            if (unaSolaVez(e)) setAbierto((v) => !v);
          }}
        >
          <Icono clave={abierto ? "cerrar" : "secciones"} tamano="grande" decorativo />
        </button>
      </span>
      {abierto ? (
        <button
          type="button"
          className={estilos["velo"]}
          tabIndex={-1}
          aria-hidden="true"
          onClick={() => {
            setAbierto(false);
          }}
        />
      ) : null}
      <nav
        id={idDelMenu}
        className={estilos["cajon"]}
        aria-label={etiquetaDeNavegacion}
        hidden={!abierto}
      >
        <ul className={estilos["entradas"]}>
          {destinos.map((destino, i) => {
            const idDelPanel = `${idDelMenu}-${String(i)}`;
            if (destino.hoja === undefined) {
              const alPie = i === destinos.length - 1;
              return (
                <li key={destino.href} className={alPie ? estilos["fija"] : undefined}>
                  <a
                    href={destino.href}
                    className={estilos["entrada"]}
                    aria-current={destino.actual === true ? "page" : undefined}
                  >
                    <span className={estilos["icono"]}>
                      <Icono clave={destino.icono} tamano="medio" decorativo />
                    </span>
                    <span>{destino.etiqueta}</span>
                  </a>
                </li>
              );
            }
            const desplegada = area === destino.href;
            return (
              <li key={destino.href}>
                <button
                  type="button"
                  className={estilos["entrada"]}
                  aria-expanded={desplegada}
                  aria-controls={idDelPanel}
                  data-actual={destino.actual === true ? "true" : undefined}
                  onClick={(e) => {
                    if (unaSolaVez(e)) setArea(desplegada ? null : destino.href);
                  }}
                >
                  <span className={estilos["icono"]}>
                    <Icono clave={destino.icono} tamano="medio" decorativo />
                  </span>
                  <span>{destino.etiqueta}</span>
                  <span className={estilos["flecha"]}>
                    <Icono clave="desplegar" tamano="medio" decorativo />
                  </span>
                </button>
                <div id={idDelPanel} className={estilos["panel"]} hidden={!desplegada}>
                  {destino.hoja.map((grupo, g) => {
                    const idDelTitulo = `${idDelPanel}-${String(g)}`;
                    return (
                      <div
                        key={`${grupo.etiqueta ?? ""}-${String(g)}`}
                        className={estilos["grupo"]}
                      >
                        {grupo.etiqueta === null ? null : (
                          <p id={idDelTitulo} className={estilos["titulo"]}>
                            {grupo.etiqueta}
                          </p>
                        )}
                        <ul
                          className={estilos["pantallas"]}
                          {...(grupo.etiqueta === null ? {} : { "aria-labelledby": idDelTitulo })}
                        >
                          {grupo.enlaces.map((e) => (
                            <li key={e.href}>
                              <a
                                href={e.href}
                                className={estilos["pantalla"]}
                                aria-current={e.actual === true ? "page" : undefined}
                              >
                                {e.etiqueta}
                              </a>
                            </li>
                          ))}
                        </ul>
                      </div>
                    );
                  })}
                </div>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}
