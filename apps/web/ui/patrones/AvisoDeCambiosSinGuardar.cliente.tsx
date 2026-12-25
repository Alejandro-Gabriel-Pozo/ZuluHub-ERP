"use client";

import { useEffect, useState, type ReactNode } from "react";
import { texto } from "../../../../src/capacidades/vocabulario/vocabulario";
import { Boton } from "../componentes/Boton.cliente";
import { Pila } from "../primitivas/Pila";
import { Texto } from "../primitivas/Texto";
import { Superposicion } from "./Superposicion";

/** La persona ya eligió salir: el aviso del navegador no le pregunta de nuevo. Una sola marca para todos los formularios de la pantalla (con dos cajas con datos, preguntaba dos veces). */
const saliendo = { current: false };

/** La forma comparable de lo escrito: sin las claves que no dicen nada (`""`, sin definir u objetos que quedaron vacíos) y con las claves en orden. Las listas conservan el suyo. */
function comparable(valor: unknown): unknown {
  if (Array.isArray(valor)) return valor.map(comparable);
  if (typeof valor !== "object" || valor === null) return valor === "" ? undefined : valor;
  const escritas = Object.entries(valor)
    .map(([clave, v]) => [clave, comparable(v)] as const)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : 1));
  return escritas.length === 0 ? undefined : Object.fromEntries(escritas);
}

/**
 * ¿Lo que se ve difiere de cómo estaba el formulario? Sin reglas por campo: se compara todo, en profundidad (renglones incluidos: agregar, quitar o reordenar es un cambio; deshacerlo, no). Un texto se
 * compara tal cual está: «10.50» y «10.5» son distintos.
 */
export function hayCambios<V extends Readonly<Record<string, unknown>>>(
  valores: V,
  inicial: V,
): boolean {
  return JSON.stringify(comparable(valores)) !== JSON.stringify(comparable(inicial));
}

/** La dirección a la que llevaría este toque si descarga la pantalla; `null` si no sale de ella (otra pestaña, descarga, `mailto:`, ancla). */
function destinoQueSale(evento: MouseEvent): string | null {
  if (evento.defaultPrevented || evento.button !== 0) return null;
  if (evento.metaKey || evento.ctrlKey || evento.shiftKey || evento.altKey) return null;
  const enlace = evento.target instanceof Element ? evento.target.closest("a[href]") : null;
  if (!(enlace instanceof HTMLAnchorElement)) return null;
  if (!["", "_self"].includes(enlace.target) || enlace.hasAttribute("download")) return null;
  const destino = new URL(enlace.href);
  if (destino.protocol !== "http:" && destino.protocol !== "https:") return null;
  const actual = new URL(window.location.href);
  const mismaPantalla =
    destino.origin === actual.origin &&
    destino.pathname === actual.pathname &&
    destino.search === actual.search;
  return mismaPantalla && destino.hash !== "" ? null : enlace.href;
}

/**
 * «HAY CAMBIOS SIN GUARDAR» (dueño, 24/12/2026, hoja 9 punto 19): con datos escritos y sin guardar, salir de la pantalla avisa. El único lugar de esta regla; cada formulario solo dice si hay
 * cambios. Dos caminos: un enlace de la app (menú, flecha «Volver») abre nuestro cuadro; recargar, cerrar la pestaña o el «atrás» que descarga la página disparan el aviso del navegador, cuyo texto
 * no se puede cambiar. NO cubre: Safari en iPhone/iPad (no muestra ese aviso), cerrar la app desde el selector de aplicaciones ni los saltos por código (`router.push`). No guarda nada de lo escrito.
 */
export function AvisoDeCambiosSinGuardar({
  hayCambios: conCambios,
  irA = (direccion) => {
    window.location.assign(direccion);
  },
}: Readonly<{ hayCambios: boolean; irA?: (direccion: string) => void }>): ReactNode {
  const [destino, setDestino] = useState<string | null>(null);
  useEffect(() => {
    if (!conCambios) return;
    saliendo.current = false;
    const alDescargar = (evento: BeforeUnloadEvent) => {
      if (!saliendo.current) evento.preventDefault();
    };
    const alTocar = (evento: MouseEvent) => {
      const adonde = destinoQueSale(evento);
      if (adonde === null) return;
      evento.preventDefault();
      evento.stopPropagation();
      saliendo.current = false;
      setDestino(adonde);
    };
    window.addEventListener("beforeunload", alDescargar);
    document.addEventListener("click", alTocar, true);
    return () => {
      window.removeEventListener("beforeunload", alDescargar);
      document.removeEventListener("click", alTocar, true);
    };
  }, [conCambios]);

  const cerrar = () => {
    setDestino(null);
  };
  return (
    <Superposicion
      abierta={conCambios && destino !== null}
      titulo={texto({}, "salon.texto.plano_editor_aviso_sin_guardar")}
      proposito="confirmar"
      alCerrar={cerrar}
      cerrable
      etiquetaDeCerrar={texto({}, "salon.texto.escritorio_cerrar")}
    >
      <Pila separacion={3}>
        <Texto>{texto({}, "formulario.sin_guardar.detalle")}</Texto>
        <Boton variante="secundaria" ancho="completo" alTocar={cerrar}>
          {texto({}, "formulario.sin_guardar.seguir")}
        </Boton>
        <Boton
          variante="peligro"
          ancho="completo"
          alTocar={() => {
            if (destino === null) return;
            saliendo.current = true;
            setDestino(null);
            irA(destino);
          }}
        >
          {texto({}, "formulario.sin_guardar.salir")}
        </Boton>
      </Pila>
    </Superposicion>
  );
}
