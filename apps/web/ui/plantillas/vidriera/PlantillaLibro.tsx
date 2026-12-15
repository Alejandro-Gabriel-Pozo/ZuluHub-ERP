import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import {
  PAGINA_INDICE,
  PAGINA_PORTADA,
  indicadorDeHoja,
  numeroDeSeccion,
  paginaDeLaSeccion,
  paginaDelAncla,
  paginaVecina,
  paginaVisible,
  type IndicadorDeHoja,
} from "../../../../../src/capacidades/experiencia/vidriera/capa-de-libro";
import { renglonesDelLibro } from "../../../../../src/capacidades/experiencia/vidriera/renglones-del-libro";
import { redesConLink } from "../../../../../src/capacidades/experiencia/vidriera/redes";
import type { TextosDeVidriera } from "../../../../../src/capacidades/experiencia/vidriera/textos";
import type {
  VistaDeProducto,
  VistaDeVidriera,
} from "../../../../../src/capacidades/experiencia/vidriera/vista";
import { Icono } from "../../iconos/Icono";
import { FamiliaDelLibro } from "./FamiliaDelLibro";
import { ItemDelLibro } from "./ItemDelLibro";
import { GuiaDelLibro } from "./GuiaDelLibro";
import { IndiceDelLibro } from "./IndiceDelLibro";
import { PortadaDelLibro } from "./PortadaDelLibro";
import { REGION_DESPLAZABLE } from "./RegionDesplazable";
import { RedesDelLibro } from "./RedesDelLibro";
import estilos from "./PlantillaLibro.module.css";

export type EnlaceAlPortalDelLibro = Readonly<{ href: string; texto: string }>;

export type PropsDePlantillaLibro = Readonly<{
  vista: VistaDeVidriera;
  textos: TextosDeVidriera;
  alAbrir: (producto: VistaDeProducto) => void;
  /** «← PORTAL»: solo si la empresa de la carta tiene un portal que se sirve (lo decide el servidor). */
  alPortal?: EnlaceAlPortalDelLibro | null;
  /** La guía de opciones está abierta (la historia del navegador manda; `PlantillaDeVidriera` la lleva). */
  guiaAbierta?: boolean;
  /** Hay una tarjeta de plato abierta: al cerrar la guía, el foco es de ella y no de la fila del índice. */
  tarjetaAbierta?: boolean;
  alAbrirGuia?: () => void;
  alCerrarGuia?: () => void;
}>;

/** Las teclas que pasan de página; dentro de un campo, un diálogo o un control propio las usa quien las recibe. */
function laTeclaEsDeOtro(destino: EventTarget | null): boolean {
  return (
    destino instanceof Element &&
    destino.closest('input, textarea, select, [role="dialog"], [role="radiogroup"]') !== null
  );
}

/** El indicador de una hoja medida en pantalla, o ninguno si todavía no hay hoja. */
function medirHoja(hoja: HTMLElement | null): IndicadorDeHoja {
  return indicadorDeHoja({
    alturaTotal: hoja?.scrollHeight ?? 0,
    alturaVisible: hoja?.clientHeight ?? 0,
    desplazamiento: hoja?.scrollTop ?? 0,
  });
}

function mismoIndicador(a: IndicadorDeHoja, b: IndicadorDeHoja): boolean {
  return (
    a.hayRiel === b.hayRiel &&
    a.hayMasAbajo === b.hayMasAbajo &&
    a.pulgarInicio === b.pulgarInicio &&
    a.pulgarAlto === b.pulgarAlto
  );
}

/**
 * El modelo Libro (03 §4; aspecto: maqueta v4 aprobada por el dueño el 01/12/2026): una CAPA sobre el mismo contenido de la Lista. Una pista horizontal con ajuste al deslizar (`scroll-snap`)
 * y una página por cada cosa: portada, índice y una por sección. Cada página se desplaza hacia abajo por dentro, con un degradé al pie y un riel fino que avisan que hay más. Es DOM común (nunca canvas):
 * el lector de pantalla, el zoom y la búsqueda del navegador siguen funcionando. Solo se monta después de hidratar (DEC-CAT-027: sin otra condición del navegador); hasta entonces la carta es la Lista
 * del servidor (el control manual «Ver como lista» y el de «Letra» se quitaron, DEC-CAT-016).
 *
 * SUPUESTO (DEC-CAT-016): dentro del Libro no hay búsqueda ni miniaturas de foto en los ítems (la maqueta no las muestra); la foto sigue en la tarjeta del producto.
 */
export function PlantillaLibro({
  vista,
  textos,
  alAbrir,
  alPortal = null,
  guiaAbierta = false,
  tarjetaAbierta = false,
  alAbrirGuia,
  alCerrarGuia,
}: PropsDePlantillaLibro) {
  const hayGuia = vista.guia.grupos.length > 0 && alAbrirGuia !== undefined;
  const filaDeLaGuia = useRef<HTMLAnchorElement>(null);
  // Al cerrar la guía desde el índice, el foco vuelve a su fila; si vino de una tarjeta, la tarjeta se encarga.
  const estabaAbierta = useRef(false);
  useEffect(() => {
    if (estabaAbierta.current && !guiaAbierta && !tarjetaAbierta) filaDeLaGuia.current?.focus();
    estabaAbierta.current = guiaAbierta;
  }, [guiaAbierta, tarjetaAbierta]);
  const pista = useRef<HTMLDivElement>(null);
  const cuadro = useRef<number | null>(null);
  const hojas = useRef<(HTMLDivElement | null)[]>([]);
  const [pagina, setPagina] = useState(PAGINA_PORTADA);
  const [indicador, setIndicador] = useState<IndicadorDeHoja>(() => medirHoja(null));
  const secciones = vista.secciones;
  const total = paginaDeLaSeccion(secciones.length);
  const idsDeSecciones = useMemo(() => secciones.map((s) => s.id), [secciones]);
  const redes = useMemo(() => redesConLink(vista.redes), [vista.redes]);

  // El título que recibe el foco cuando la página nueva ya está activa: una página fuera de foco es `inert` y no lo acepta.
  const tituloPorEnfocar = useRef<string | null>(null);
  useEffect(() => {
    if (tituloPorEnfocar.current === null) return;
    document.getElementById(tituloPorEnfocar.current)?.focus({ preventScroll: true });
    tituloPorEnfocar.current = null;
  });

  // El riel y el degradé siguen a la hoja de la página activa: al desplazarla, al cambiar de tamaño y al cambiar de página.
  useEffect(() => {
    const hoja = hojas.current[pagina] ?? null;
    function actualizar() {
      const nuevo = medirHoja(hoja);
      setIndicador((actual) => (mismoIndicador(actual, nuevo) ? actual : nuevo));
    }
    actualizar();
    if (hoja === null) return undefined;
    hoja.addEventListener("scroll", actualizar, { passive: true });
    window.addEventListener("resize", actualizar);
    const observador =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(actualizar);
    observador?.observe(hoja);
    return () => {
      hoja.removeEventListener("scroll", actualizar);
      window.removeEventListener("resize", actualizar);
      observador?.disconnect();
    };
  }, [pagina]);

  // La página a la que se desliza por mando propio (botones, teclado, índice): mientras dura el deslizamiento,
  // las posiciones de paso no cambian la página, o el contador y los botones parpadearían.
  const rumbo = useRef<number | null>(null);
  const soltarElRumbo = useRef<ReturnType<typeof setTimeout> | null>(null);
  const paginaActual = useRef(PAGINA_PORTADA);
  const fijarPagina = useCallback((destino: number) => {
    paginaActual.current = destino;
    setPagina(destino);
  }, []);

  const irA = useCallback(
    (destino: number, opciones: { enfocarElTitulo?: boolean; instantaneo?: boolean } = {}) => {
      const elemento = pista.current;
      if (elemento === null) return;
      fijarPagina(destino);
      if (opciones.instantaneo !== true) {
        rumbo.current = destino;
        // Si el deslizamiento se interrumpe (un toque en el medio) la página vuelve a seguir al dedo.
        if (soltarElRumbo.current !== null) clearTimeout(soltarElRumbo.current);
        soltarElRumbo.current = setTimeout(() => {
          rumbo.current = null;
          // Si el deslizamiento terminó en otra página que la pedida (el navegador lo frenó o lo ajustó al encaje) y no llegó otro aviso de desplazamiento, la página activa se alinea con la que se ve: una página
          // visible pero «inerte» no recibe toques (en iPhone, tocar un plato no hacía nada).
          const elemento = pista.current;
          if (elemento === null) return;
          fijarPagina(paginaVisible(elemento.scrollLeft, elemento.clientWidth, total));
        }, 800);
      }
      // Sin `scrollTo` (entornos sin layout) no hay a dónde deslizar: queda la página elegida.
      elemento.scrollTo?.({
        left: destino * elemento.clientWidth,
        behavior: opciones.instantaneo === true ? "instant" : "smooth",
      });
      if (opciones.enfocarElTitulo !== true) return;
      tituloPorEnfocar.current = secciones[destino - PAGINA_INDICE - 1]?.id ?? null;
    },
    [secciones, fijarPagina, total],
  );

  // `#<slug>` abre esa sección y deja el foco en su título.
  const yaLeyoElAncla = useRef(false);
  useEffect(() => {
    // Solo al montar: después, la página la mandan los controles.
    if (yaLeyoElAncla.current) return;
    yaLeyoElAncla.current = true;
    const destino = paginaDelAncla(window.location.hash, idsDeSecciones);
    if (destino !== null) irA(destino, { enfocarElTitulo: true, instantaneo: true });
  }, [idsDeSecciones, irA]);

  useEffect(() => {
    function alTocarUnaTecla(evento: KeyboardEvent) {
      // Con la guía abierta las flechas no pasan de página del Libro que quedó debajo.
      if (guiaAbierta) return;
      if (evento.defaultPrevented || evento.altKey || evento.ctrlKey || evento.metaKey) return;
      if (evento.key !== "ArrowLeft" && evento.key !== "ArrowRight") return;
      if (laTeclaEsDeOtro(evento.target)) return;
      evento.preventDefault();
      irA(paginaVecina(paginaActual.current, evento.key === "ArrowRight" ? 1 : -1, total));
    }
    window.addEventListener("keydown", alTocarUnaTecla);
    return () => {
      window.removeEventListener("keydown", alTocarUnaTecla);
    };
  }, [total, irA, guiaAbierta]);

  useEffect(
    () => () => {
      if (cuadro.current !== null) cancelAnimationFrame(cuadro.current);
      if (soltarElRumbo.current !== null) clearTimeout(soltarElRumbo.current);
    },
    [],
  );

  function alDeslizar() {
    if (cuadro.current !== null) return;
    cuadro.current = requestAnimationFrame(() => {
      cuadro.current = null;
      const elemento = pista.current;
      if (elemento === null) return;
      const visible = paginaVisible(elemento.scrollLeft, elemento.clientWidth, total);
      if (rumbo.current !== null) {
        if (visible === rumbo.current) rumbo.current = null;
        return;
      }
      fijarPagina(visible);
    });
  }

  const enElIndice = pagina === PAGINA_INDICE;
  const numeroDeLaPagina = `${pagina + 1} / ${total}`;
  const estiloDelPulgar: CSSProperties = {
    top: `${indicador.pulgarInicio}%`,
    height: `${indicador.pulgarAlto}%`,
  };

  return (
    <div
      className={estilos["libro"]}
      data-pagina-actual={pagina === PAGINA_PORTADA ? "portada" : enElIndice ? "indice" : "seccion"}
      data-redes={redes.length === 0 ? "no" : "si"}
    >
      {alPortal === null ? null : (
        <a className={estilos["portal"]} href={alPortal.href}>
          {alPortal.texto}
        </a>
      )}

      <div className={estilos["cuerpo"]} inert={guiaAbierta}>
        <div ref={pista} className={estilos["pista"]} onScroll={alDeslizar}>
          <div
            ref={(el) => {
              hojas.current[PAGINA_PORTADA] = el;
            }}
            className={`${estilos["pagina"]} ${estilos["paginaDePortada"]}`}
            inert={pagina !== PAGINA_PORTADA}
            data-pagina="portada"
          >
            <PortadaDelLibro vista={vista} textos={textos} />
          </div>

          <div
            ref={(el) => {
              hojas.current[PAGINA_INDICE] = el;
            }}
            className={`${estilos["pagina"]} ${estilos["hoja"]}`}
            inert={pagina !== PAGINA_INDICE}
            {...REGION_DESPLAZABLE}
            data-pagina="indice"
          >
            <IndiceDelLibro
              secciones={secciones}
              textos={textos}
              alIrALaSeccion={(i) => {
                irA(paginaDeLaSeccion(i), { enfocarElTitulo: true });
              }}
              {...(hayGuia ? { alAbrirGuia } : {})}
              refDeLaFilaDeLaGuia={filaDeLaGuia}
            />
          </div>

          {secciones.map((s, i) => {
            const n = numeroDeSeccion(paginaDeLaSeccion(i)) ?? i + 1;
            return (
              <div
                key={s.id}
                ref={(el) => {
                  hojas.current[paginaDeLaSeccion(i)] = el;
                }}
                className={`${estilos["pagina"]} ${estilos["hoja"]}`}
                inert={pagina !== paginaDeLaSeccion(i)}
                {...REGION_DESPLAZABLE}
                data-pagina="seccion"
              >
                <p
                  className={estilos["numeroDeSeccion"]}
                  aria-label={textos.libroSeccionNDeM
                    .replace("{n}", () => String(n))
                    .replace("{m}", () => String(secciones.length))}
                >
                  {n} / {secciones.length}
                </p>
                <h2 id={s.id} tabIndex={-1} className={estilos["titulo"]}>
                  {s.nombre}
                </h2>
                <ul className={estilos["items"]}>
                  {renglonesDelLibro(s).map((renglon) =>
                    renglon.tipo === "producto" ? (
                      <ItemDelLibro
                        key={renglon.producto.segmento}
                        producto={renglon.producto}
                        textos={textos}
                        alAbrir={alAbrir}
                        indice={`pd-libro-${renglon.producto.segmento}`}
                      />
                    ) : (
                      <FamiliaDelLibro
                        key={`familia-${renglon.familia.productos[0]?.producto.segmento}`}
                        familia={renglon.familia}
                        textos={textos}
                        alAbrir={alAbrir}
                      />
                    ),
                  )}
                </ul>
                <p className={estilos["iva"]}>{textos.precioConIva}</p>
              </div>
            );
          })}
        </div>

        <div
          className={estilos["riel"]}
          data-activo={indicador.hayRiel && pagina !== PAGINA_PORTADA ? "si" : "no"}
          aria-hidden="true"
        >
          <i style={estiloDelPulgar} />
        </div>
      </div>

      <div className={estilos["barra"]} inert={guiaAbierta}>
        <div
          className={estilos["degrade"]}
          data-activo={indicador.hayMasAbajo && pagina !== PAGINA_PORTADA ? "si" : "no"}
          aria-hidden="true"
        />
        <div className={estilos["controles"]}>
          <button
            type="button"
            className={estilos["flecha"]}
            aria-label={textos.libroAnterior}
            disabled={pagina === PAGINA_PORTADA}
            onClick={() => {
              irA(paginaVecina(pagina, -1, total));
            }}
          >
            <Icono clave="atras" decorativo />
          </button>
          {enElIndice ? (
            <p className={estilos["contador"]} role="status">
              {numeroDeLaPagina}
            </p>
          ) : (
            <button
              type="button"
              className={estilos["indiceBoton"]}
              onClick={() => {
                irA(PAGINA_INDICE);
              }}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                <path d="M4 11.5 12 5l8 6.5" />
                <path d="M6.5 10.5V19h11v-8.5" />
                <path d="M10 19v-5h4v5" />
              </svg>
              <span>{textos.libroIndice}</span>
            </button>
          )}
          <button
            type="button"
            className={`${estilos["flecha"]} ${estilos["siguiente"]}`}
            aria-label={textos.libroSiguiente}
            disabled={pagina === total - 1}
            onClick={() => {
              irA(paginaVecina(pagina, 1, total));
            }}
          >
            <Icono clave="atras" decorativo />
          </button>
        </div>
        <RedesDelLibro redes={redes} textos={textos} />
      </div>

      {guiaAbierta && alCerrarGuia !== undefined ? (
        <GuiaDelLibro guia={vista.guia} textos={textos} alCerrar={alCerrarGuia} />
      ) : null}
    </div>
  );
}
