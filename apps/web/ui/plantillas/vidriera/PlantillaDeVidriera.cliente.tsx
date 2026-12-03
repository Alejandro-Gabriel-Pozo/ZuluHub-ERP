"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import {
  msConLaListaALaVista,
  puedeMontarseElLibro,
} from "../../../../../src/capacidades/experiencia/vidriera/capa-de-libro";
import {
  PRODUCTOS_PARA_BUSCAR,
  filtrarSecciones,
} from "../../../../../src/capacidades/experiencia/vidriera/busqueda";
import type { TextosDeVidriera } from "../../../../../src/capacidades/experiencia/vidriera/textos";
import type {
  VistaDeVidriera,
  VistaDeProducto,
} from "../../../../../src/capacidades/experiencia/vidriera/vista";
import { Boton } from "../../componentes/Boton.cliente";
import { BuscarEnVidriera } from "./BuscarEnVidriera";
import { CLASE_DE_LETRA_DE_LA_CARTA } from "./LetraDeLaCarta";
import { CabeceraDeLaCarta } from "./CabeceraDeLaCarta";
import { atributosDeLaCara } from "./IdentidadDeLaCarta";
import { BotonFlotanteDeSecciones, IndiceDeSecciones } from "./IndiceDeSecciones";
import { ListaDeVidriera } from "./ListaDeVidriera";
import estilos from "./PlantillaDeVidriera.module.css";
import { PlantillaLibro, type EnlaceAlPortalDelLibro } from "./PlantillaLibro";
import { TarjetaDeProducto } from "./TarjetaDeProducto";

export type PropsDePlantillaDeVidriera = Readonly<{
  vista: VistaDeVidriera;
  textos: TextosDeVidriera;
  /** «← PORTAL» dentro del Libro (la Lista lo recibe de la página): solo si la empresa tiene un portal que se sirve. */
  alPortal?: EnlaceAlPortalDelLibro | null;
}>;

const nadie = () => () => {};

/** Falso en el servidor y en la primera pintura; verdadero cuando ya hay JavaScript funcionando. */
function useHidratada(): boolean {
  return useSyncExternalStore(
    nadie,
    () => true,
    () => false,
  );
}

/** Lo que el navegador informa de la conexión; no está en los tipos de `lib.dom`. */
type ConexionDelNavegador = Readonly<{ saveData?: boolean; effectiveType?: string }>;

/** Cuándo se pintó por primera vez (ms desde el inicio de la navegación), o `null` si el navegador no lo informa o todavía no pintó. */
function instanteDeLaPrimeraPintura(): number | null {
  const pintura = performance.getEntriesByName("first-contentful-paint")[0];
  return pintura === undefined ? null : pintura.startTime;
}

/** Si el navegador sabe medir la pintura (`PerformanceObserver.supportedEntryTypes` incluye «paint»): sin eso, no hay primera pintura que esperar y se sigue como antes. */
function elNavegadorMideLaPintura(): boolean {
  if (typeof PerformanceObserver === "undefined") return false;
  const tipos = (PerformanceObserver as { supportedEntryTypes?: readonly string[] })
    .supportedEntryTypes;
  return tipos?.includes("paint") === true;
}

/**
 * ¿Se puede montar el Libro? Se mide una sola vez, cuando ya hay JavaScript: si la Lista ya llevaba mucho a la vista (desde la primera pintura), hay ahorro de datos,
 * red lenta o movimiento reducido, la carta se queda en Lista (03 §4.4).
 */
function medirSiPuedeMontarseElLibro(): boolean {
  const conexion = (navigator as Navigator & { connection?: ConexionDelNavegador }).connection;
  return puedeMontarseElLibro({
    msConLaListaALaVista: msConLaListaALaVista(
      performance.now(),
      instanteDeLaPrimeraPintura(),
      elNavegadorMideLaPintura(),
    ),
    ahorroDeDatos: conexion?.saveData === true,
    tipoDeRed: conexion?.effectiveType ?? null,
    movimientoReducido: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  });
}

/** El segmento del producto que dejó `history.pushState` al abrir su tarjeta, o `null`. */
function segmentoGuardado(estado: unknown): string | null {
  if (typeof estado !== "object" || estado === null || !("zhTarjeta" in estado)) return null;
  return typeof estado.zhTarjeta === "string" ? estado.zhTarjeta : null;
}

/** Si el estado del historial dice que la guía de opciones está abierta (`history.pushState` al abrirla). */
function guiaGuardada(estado: unknown): boolean {
  return (
    typeof estado === "object" && estado !== null && "zhGuia" in estado && estado.zhGuia === true
  );
}

/**
 * La plantilla de la carta (capa 5, modelo Lista): cabecera, herramientas («Buscar»), índice, la
 * lista de secciones, el botón flotante «Secciones» y la tarjeta del producto. Todo el HTML sale del servidor
 * y se lee sin JavaScript; con él, el toque abre la tarjeta sin perder el lugar (la dirección del producto
 * entra al historial y «Atrás» la cierra) y se filtra con la búsqueda.
 *
 * La letra es una sola (DEC-CAT-016, dueño 01/12/2026: se quitaron el control «Letra» y la perilla `letra_base`). Si el modelo es Libro, el navegador lo monta
 * solo cuando el entorno lo permite; si no (ahorro de datos, red lenta, movimiento reducido), la carta se queda en Lista: esa reserva es automática y no hay control manual.
 */
export function PlantillaDeVidriera({
  vista,
  textos,
  alPortal = null,
}: PropsDePlantillaDeVidriera) {
  const hidratada = useHidratada();
  const [consulta, setConsulta] = useState("");
  const [abierto, setAbierto] = useState<string | null>(null);
  // La guía de opciones (dueño, 02/12/2026): como la tarjeta, vive en el historial, así «Atrás» la cierra y vuelve a donde se estaba.
  const [guiaAbierta, setGuiaAbierta] = useState(false);
  // Se mide una vez, en la primera pintura con JavaScript (en el servidor no hay nada que medir: queda en `false`).
  // El Libro igual espera a `hidratada`, así que lo que sale del servidor y la hidratación coinciden.
  const [libroPosible] = useState(
    () =>
      vista.modelo === "LIBRO" && typeof window !== "undefined" && medirSiPuedeMontarseElLibro(),
  );
  const enLibro = vista.modelo === "LIBRO" && hidratada && libroPosible;

  const productos = useMemo(
    () => new Map(vista.secciones.flatMap((s) => s.productos).map((p) => [p.segmento, p])),
    [vista],
  );
  const conBusqueda = vista.totalDeProductos > PRODUCTOS_PARA_BUSCAR;
  const filtrado = useMemo(
    () => filtrarSecciones(vista.secciones, consulta),
    [vista.secciones, consulta],
  );
  const buscando = consulta.trim() !== "";

  // «Atrás» y «Adelante» del navegador abren y cierran la tarjeta: la dirección del producto es del historial.
  useEffect(() => {
    function alMoverseEnElHistorial() {
      setAbierto(segmentoGuardado(window.history.state));
      setGuiaAbierta(guiaGuardada(window.history.state));
    }
    window.addEventListener("popstate", alMoverseEnElHistorial);
    return () => {
      window.removeEventListener("popstate", alMoverseEnElHistorial);
    };
  }, []);

  function abrir(producto: VistaDeProducto) {
    window.history.pushState({ zhTarjeta: producto.segmento }, "", producto.href);
    setAbierto(producto.segmento);
  }

  function abrirGuia() {
    // La tarjeta (si la guía se abrió desde ella) queda en el historial: «Atrás» la devuelve.
    window.history.pushState({ zhGuia: true }, "", window.location.href);
    setGuiaAbierta(true);
    setAbierto(null);
  }

  function cerrarGuia() {
    if (guiaGuardada(window.history.state)) window.history.back();
    else setGuiaAbierta(false);
  }

  function cerrar() {
    // Si la tarjeta entró al historial, se sale por «Atrás» (queda la carta tal cual estaba); si no, se cierra.
    if (segmentoGuardado(window.history.state) === null) setAbierto(null);
    else window.history.back();
  }

  const anuncio = !buscando
    ? ""
    : filtrado.total === 0
      ? textos.buscarSinResultados.replace("{texto}", () => consulta.trim())
      : filtrado.total === 1
        ? textos.buscarUnResultado
        : textos.buscarResultados.replace("{cantidad}", () => String(filtrado.total));

  return (
    <main
      className={[CLASE_DE_LETRA_DE_LA_CARTA, estilos["raiz"]].join(" ")}
      data-libro={enLibro ? "" : undefined}
      {...atributosDeLaCara(vista.identidad)}
    >
      {enLibro ? (
        <PlantillaLibro
          vista={vista}
          textos={textos}
          alAbrir={abrir}
          alPortal={alPortal}
          guiaAbierta={guiaAbierta}
          tarjetaAbierta={abierto !== null}
          alAbrirGuia={abrirGuia}
          alCerrarGuia={cerrarGuia}
        />
      ) : (
        <>
          <CabeceraDeLaCarta vista={vista} />
          {conBusqueda ? (
            <div className={estilos["herramientas"]}>
              {hidratada ? (
                <BuscarEnVidriera
                  consulta={consulta}
                  alCambiar={setConsulta}
                  anuncio={anuncio}
                  textos={textos}
                />
              ) : null}
            </div>
          ) : null}

          {filtrado.secciones.length === 0 ? null : (
            <IndiceDeSecciones secciones={filtrado.secciones} textos={textos} />
          )}
          <ListaDeVidriera secciones={filtrado.secciones} textos={textos} alAbrir={abrir} />
          {buscando && filtrado.total === 0 ? (
            <div className={estilos["vacio"]}>
              <Boton
                variante="secundaria"
                alTocar={() => {
                  setConsulta("");
                  // El botón desaparece al limpiar: el foco vuelve al campo, que es donde se sigue.
                  document.querySelector<HTMLInputElement>('[role="search"] input')?.focus();
                }}
              >
                {textos.buscarLimpiar}
              </Boton>
            </div>
          ) : null}
          <BotonFlotanteDeSecciones textos={textos} />
          <p className={estilos["pie"]}>{textos.precioConIva}</p>
        </>
      )}

      <TarjetaDeProducto
        producto={abierto === null ? null : (productos.get(abierto) ?? null)}
        textos={textos}
        alCerrar={cerrar}
        {...(enLibro && vista.guia.grupos.length > 0 ? { alAbrirGuia: abrirGuia } : {})}
      />
    </main>
  );
}
