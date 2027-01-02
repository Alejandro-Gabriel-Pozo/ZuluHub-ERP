import { appendFileSync } from "node:fs";
import type { Page } from "playwright";

/**
 * Las reglas de pantalla chica de un recorrido (dueño, 05/12/2026: pisos táctiles 48 px en operación y 44 px en administración, celular = 430 px de ancho o menos,
 * y las reglas entran una semana «solo midiendo» antes de fallar el CI; DEC-PAN-001 a DEC-PAN-003). Se miran en el navegador real, sobre el estado final de la pantalla:
 *  - R-SCROLL: la página no se desplaza hacia el costado (`scrollWidth` no pasa de `clientWidth`).
 *  - R-TACTIL: todo botón, enlace que no va dentro de un texto, selector, campo y `role=button|tab|menuitem` mide al menos `--objetivo-minimo` (el de su superficie) en ancho y en alto; una casilla o
 *    un botón de opción se mide por su rótulo.
 *  - R-SUPERPOSICION: dos hermanos visibles de una fila o lista (en flujo, no en línea) no se pisan más de 2 px en ancho y en alto.
 *  - R-SELECTOR: un selector muestra su valor: el texto elegido entra en su ancho útil o, recortado con puntos suspensivos, deja ver al menos 6 caracteres.
 *  - R-BOTON-RECORTADO: el texto de un botón o enlace de acción no queda cortado (`scrollWidth` no pasa de `clientWidth`).
 * Previene: lo que halló la primera vuelta de Usuario 0 en celular (un selector de medio de pago de 48×48 sin su valor, un estado de cuenta con filas encimadas) y que nadie ve hasta que alguien opera.
 *
 * MODO «SOLO MIDIENDO»: `medirPantallaChica` NUNCA falla ni cambia lo que devuelve el recorrido; informa cada hallazgo (`[pantalla-chica] …` en la salida y, si la variable
 * `PEDERNAL_INFORME_PANTALLA_CHICA` apunta a un archivo, una línea por hallazgo). Pasa a fallar con la deuda por pantalla medida (arquitectura/deuda, presupuesto que solo baja), en otro cambio.
 * Chequeo: `pantalla-chica.recorrido.ts` (un caso malo por regla y uno bueno, en Chromium real).
 */

/** Hasta qué ancho de ventana una pantalla es «de celular» (DEC-PAN-003). */
const ANCHO_MAXIMO_DE_CELULAR = 430;

export const REGLAS_DE_PANTALLA_CHICA = [
  "R-SCROLL",
  "R-TACTIL",
  "R-SUPERPOSICION",
  "R-SELECTOR",
  "R-BOTON-RECORTADO",
] as const;
type ReglaDePantallaChica = (typeof REGLAS_DE_PANTALLA_CHICA)[number];

export type HallazgoDePantallaChica = Readonly<{
  regla: ReglaDePantallaChica;
  /** Qué elemento (etiqueta y rótulo) o `documento`. */
  donde: string;
  detalle: string;
}>;

/** Cuántos hallazgos de una misma regla se anotan por pantalla: el resto se cuenta, no se lista. */
const TOPE_POR_REGLA = 20;

/** Se evalúa dentro de la página. Sin dependencias: una función que devuelve la lista de hallazgos. */
const SCRIPT_DE_LA_AUDITORIA = `(() => {
  const TOPE = ${TOPE_POR_REGLA};
  const hallazgos = [];
  const porRegla = {};
  const anotar = (regla, donde, detalle) => {
    porRegla[regla] = (porRegla[regla] || 0) + 1;
    if (porRegla[regla] <= TOPE) hallazgos.push({ regla, donde, detalle });
  };
  const medida = (r) => Math.round(r.width) + "×" + Math.round(r.height);
  const descripcion = (el) => {
    const rotulo = (el.getAttribute("aria-label") || el.textContent || el.value || "").replace(/\\s+/g, " ").trim().slice(0, 30);
    return el.tagName.toLowerCase() + (el.id ? "#" + el.id : "") + (rotulo === "" ? "" : " «" + rotulo + "»");
  };
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width <= 2 || r.height <= 2) return false;
    const e = getComputedStyle(el);
    return e.visibility === "visible" && e.display !== "none";
  };

  if (document.documentElement.scrollWidth > document.documentElement.clientWidth) {
    anotar("R-SCROLL", "documento", "el contenido mide " + document.documentElement.scrollWidth + " px y la pantalla " + document.documentElement.clientWidth + " px");
  }

  const raiz = parseFloat(getComputedStyle(document.documentElement).fontSize);
  const minimoDe = (el) => {
    const m = /^([0-9.]+)(rem|px)$/.exec(getComputedStyle(el).getPropertyValue("--objetivo-minimo").trim());
    if (m === null) return null;
    return m[2] === "rem" ? parseFloat(m[1]) * raiz : parseFloat(m[1]);
  };
  const vistos = new Set();
  for (const el of document.querySelectorAll('button, a[href], select, input:not([type="hidden"]), [role="button"], [role="tab"], [role="menuitem"]')) {
    const esOpcion = el.tagName === "INPUT" && (el.type === "checkbox" || el.type === "radio");
    const blanco = esOpcion ? el.closest("label") || (el.id ? document.querySelector('label[for="' + el.id + '"]') : null) || el : el;
    if (vistos.has(blanco) || !visible(blanco)) continue;
    vistos.add(blanco);
    if (el.tagName === "A" && getComputedStyle(el).display === "inline") continue;
    const minimo = minimoDe(blanco);
    if (minimo === null) continue;
    const r = blanco.getBoundingClientRect();
    if (r.width + 0.5 < minimo || r.height + 0.5 < minimo) {
      anotar("R-TACTIL", descripcion(blanco), "mide " + medida(r) + " y el mínimo es " + Math.round(minimo) + "×" + Math.round(minimo));
    }
  }

  for (const padre of document.body.querySelectorAll("*")) {
    if (padre.children.length < 2 || padre.children.length > 100 || padre instanceof SVGElement || padre.tagName === "SELECT") continue;
    const hijos = Array.from(padre.children).filter((h) => {
      if (["SCRIPT", "STYLE", "BR", "TEMPLATE", "OPTION", "OPTGROUP"].includes(h.tagName) || h instanceof SVGElement) return false;
      const e = getComputedStyle(h);
      if (e.display === "inline" || e.display === "contents" || e.display === "none") return false;
      if (e.position === "absolute" || e.position === "fixed" || e.position === "sticky") return false;
      return visible(h);
    });
    pares: for (let i = 0; i < hijos.length; i++) {
      for (let j = i + 1; j < hijos.length; j++) {
        const a = hijos[i].getBoundingClientRect();
        const b = hijos[j].getBoundingClientRect();
        const ancho = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const alto = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (ancho > 2 && alto > 2) {
          anotar("R-SUPERPOSICION", descripcion(hijos[i]) + " con " + descripcion(hijos[j]), "se pisan " + Math.round(ancho) + "×" + Math.round(alto) + " px");
          break pares;
        }
      }
    }
  }

  const lienzo = document.createElement("canvas").getContext("2d");
  for (const selector of document.querySelectorAll("select")) {
    if (!visible(selector) || selector.selectedOptions.length === 0) continue;
    const texto = (selector.selectedOptions[0].textContent || "").trim();
    if (texto === "") continue;
    const e = getComputedStyle(selector);
    lienzo.font = e.fontStyle + " " + e.fontWeight + " " + e.fontSize + " " + e.fontFamily;
    const ancho = lienzo.measureText(texto).width;
    const flecha = e.appearance === "none" ? 0 : 24;
    const util = Math.max(0, selector.clientWidth - parseFloat(e.paddingLeft) - parseFloat(e.paddingRight) - flecha);
    if (util >= ancho) continue;
    const visibles = Math.floor(util / (ancho / texto.length));
    if (visibles >= Math.min(6, texto.length)) continue;
    anotar("R-SELECTOR", descripcion(selector), "deja ver " + visibles + " caracteres de «" + texto + "» (ancho útil " + Math.round(util) + " px, el texto necesita " + Math.round(ancho) + " px)");
  }

  for (const el of document.querySelectorAll('button, [role="button"], a[href]')) {
    if (!visible(el) || getComputedStyle(el).display === "inline") continue;
    if (el.scrollWidth > el.clientWidth + 1) {
      anotar("R-BOTON-RECORTADO", descripcion(el), "el texto mide " + el.scrollWidth + " px y el botón deja " + el.clientWidth + " px");
    }
  }

  for (const regla of Object.keys(porRegla)) {
    if (porRegla[regla] > TOPE) hallazgos.push({ regla, donde: "…", detalle: "y " + (porRegla[regla] - TOPE) + " más" });
  }
  return hallazgos;
})()`;

/** Todo lo que la pantalla de ahora no cumple de las reglas de pantalla chica (sin importar el ancho de la ventana). */
export async function auditarPantallaChica(
  pagina: Page,
): Promise<readonly HallazgoDePantallaChica[]> {
  return pagina.evaluate<HallazgoDePantallaChica[]>(SCRIPT_DE_LA_AUDITORIA);
}

/** Una línea por hallazgo: la pantalla (la ruta sin la dirección del servidor), la regla, el elemento y el detalle. */
export function lineaDeInforme(ruta: string, h: HallazgoDePantallaChica): string {
  return [ruta, h.regla, h.donde, h.detalle].join("\t");
}

const yaInformados = new Set<string>();

function informarPorDefecto(linea: string): void {
  if (yaInformados.has(linea)) return;
  yaInformados.add(linea);
  console.warn(`[pantalla-chica] ${linea}`);
  const archivo = process.env["PEDERNAL_INFORME_PANTALLA_CHICA"];
  if (archivo !== undefined && archivo !== "") appendFileSync(archivo, `${linea}\n`);
}

/**
 * MODO «SOLO MIDIENDO»: si la ventana es de celular, audita la pantalla y informa cada hallazgo. Nunca lanza: una falla de la propia medición se informa y el recorrido sigue. `informar` es
 * un parámetro para que la prueba vea qué se informa.
 */
export async function medirPantallaChica(
  pagina: Page,
  informar: (linea: string) => void = informarPorDefecto,
): Promise<void> {
  const ventana = pagina.viewportSize();
  if (ventana === null || ventana.width > ANCHO_MAXIMO_DE_CELULAR) return;
  try {
    const ruta = new URL(pagina.url()).pathname;
    for (const h of await auditarPantallaChica(pagina)) informar(lineaDeInforme(ruta, h));
  } catch (error) {
    informar(`sin medir\t-\t-\t${error instanceof Error ? error.message : String(error)}`);
  }
}
