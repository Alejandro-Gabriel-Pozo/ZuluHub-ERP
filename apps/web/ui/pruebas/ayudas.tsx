import axe from "axe-core";
import { describe, expect, it, vi } from "vitest";
import { page, userEvent, type Locator } from "vitest/browser";
import "../tokens.css";

/**
 * Ayudas de las pruebas de componentes (corren en Chromium real, viewport de celular 390 x 844).
 * Este archivo no es una prueba: lo usan las pruebas de `ui/`.
 */

const ETIQUETAS_DE_AXE = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];

/** Cuánto se espera, como máximo, a que terminen las animaciones: una que no termina no cuelga la prueba (axe mide igual al vencer el plazo). */
const TOPE_DE_ANIMACIONES_MS = 2000;

/**
 * Espera a que no quede ninguna transición ni animación FINITA en curso (las infinitas, como un esqueleto, no). Se vuelve a mirar después de cada ronda: una transición que
 * cambia de destino a mitad de camino (un botón que se habilita y enseguida recibe el `:hover` o el `:active` del clic) se CANCELA y la reemplaza otra. La cancelada rechaza
 * `finished`: esperar solo las que había al empezar daba por terminado lo que seguía corriendo, y axe medía el contraste con el fondo a medio camino (caso real: «Emitir
 * factura», 4,43 contra 4,5, una de cada tantas corridas con la máquina cargada). `getAnimations()` sincroniza los estilos antes de contestar, así que ve la nueva.
 * Previene: una violación de `color-contrast` intermitente. Chequeo: `ayudas.test.tsx` («espera también a la transición que reemplaza a otra»).
 */
async function esperarQueTerminenLasAnimaciones(): Promise<void> {
  const limite = performance.now() + TOPE_DE_ANIMACIONES_MS;
  for (;;) {
    const enCurso = document
      .getAnimations()
      .filter((animacion) => animacion.effect?.getComputedTiming().iterations !== Infinity);
    const restante = limite - performance.now();
    if (enCurso.length === 0 || restante <= 0) return;
    await Promise.race([
      Promise.allSettled(enCurso.map((animacion) => animacion.finished)),
      new Promise<void>((resolver) => setTimeout(resolver, restante)),
    ]);
  }
}

/**
 * Corre axe sobre `raiz` con el contraste incluido (es navegador real: calcula el color pintado) y
 * devuelve las violaciones como texto, para comparar con `[]`. Un componente suelto no es una página:
 * las reglas de página (una región principal, un `h1`, todo dentro de un landmark) solo se exigen con
 * `pagina: true`, que usan las plantillas. Antes de medir espera a que terminen las transiciones y animaciones finitas en curso, también las que reemplazan a otra
 * (`esperarQueTerminenLasAnimaciones`): tras un cambio de estado (un botón que se habilita) el fondo está a medio camino y el contraste medido no es el final.
 */
export async function violacionesDeAccesibilidad(
  raiz: Element = document.body,
  { pagina = false }: { pagina?: boolean } = {},
): Promise<string[]> {
  await esperarQueTerminenLasAnimaciones();
  const resultado = await axe.run(raiz, {
    runOnly: { type: "tag", values: ETIQUETAS_DE_AXE },
    rules: pagina
      ? {}
      : {
          region: { enabled: false },
          "landmark-one-main": { enabled: false },
          "page-has-heading-one": { enabled: false },
        },
  });
  return resultado.violations.map(
    (v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(" ")).join(", ")})`,
  );
}

/**
 * Simula que el navegador pierde (o recupera) la conexión: cambia `navigator.onLine` y avisa con el
 * evento de siempre. Una red caída de verdad corta también la conexión de Vitest con su servidor, así
 * que no se usa `context.setOffline`. Hay que llamar a `restaurarConexion` al terminar.
 */
export function simularConexion(enLinea: boolean): void {
  Object.defineProperty(navigator, "onLine", { configurable: true, get: () => enLinea });
  window.dispatchEvent(new Event(enLinea ? "online" : "offline"));
}

export function restaurarConexion(): void {
  Reflect.deleteProperty(navigator, "onLine");
}

/** Abre el menú lateral (el botón de la cabecera) si está cerrado y devuelve su navegación: el menú ya no está siempre a la vista, hay que abrirlo para tocar un destino. */
export async function abrirElMenu(nombre = "Navegación principal"): Promise<Locator> {
  const boton = page.getByRole("button", { name: nombre, expanded: false });
  if (boton.elements().length > 0) await boton.click();
  return page.getByRole("navigation", { name: nombre });
}

/**
 * Un click del DOM, sin las esperas de Playwright (que no actúa sobre un botón `aria-disabled` ni sobre
 * dos toques en el mismo instante). Es el dedo que llega tarde o que toca dos veces.
 */
export function tocar(locator: Locator): void {
  const elemento = locator.element();
  if (elemento instanceof HTMLElement) elemento.click();
}

/**
 * Dice si `accion` (el botón o enlace de crear) está en el documento ANTES del primer elemento de la lista: en una lista que crece sin tope, el botón al final queda a miles de
 * píxeles de la entrada (hallazgo H16 del informe de Usuario 0: Nuevo producto a 4157 de 4354 px en tablet). Compara el orden del documento, no coordenadas, así no depende del ancho.
 */
export function estaAntesDeLaLista(accion: Element, primerItem: Element): boolean {
  return (accion.compareDocumentPosition(primerItem) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
}

/**
 * Corre `correr` y espera el evento `reset` del formulario que React 19 dispara al terminar una acción; dice si quedó cancelado (`defaultPrevented`, visto desde `document`, o sea después de
 * React: lo que cancela `sinReiniciar`). Sirve para comprobar lo que queda en los campos DESPUÉS del reinicio y no antes (el reinicio llega un rato después de que el botón queda libre: una
 * aserción apurada pasa aunque el defecto esté).
 */
export async function conReinicio(correr: () => void): Promise<boolean> {
  let cancelado: boolean | null = null;
  const alReiniciar = (e: Event) => {
    cancelado = e.defaultPrevented;
  };
  document.addEventListener("reset", alReiniciar);
  try {
    correr();
    await vi.waitFor(() => expect(cancelado).not.toBeNull());
  } finally {
    document.removeEventListener("reset", alReiniciar);
  }
  return cancelado === true;
}

/** Los cinco estados de un componente interactivo ([01] §4.1): la lista de verificación de cada uno. */
const ESTADOS_DE_COMPONENTE = ["normal", "foco", "cargando", "error", "deshabilitado"] as const;
export type EstadoDeComponente = (typeof ESTADOS_DE_COMPONENTE)[number];

/** Una casilla de la lista: la prueba de ese estado, o por qué no aplica (con motivo, no un «n/a»). */
export type CasillaDeEstado = (() => Promise<void>) | Readonly<{ noAplica: string }>;

/**
 * La matriz de estados de un componente interactivo, como lista de verificación DENTRO de sus pruebas: no se
 * puede omitir un estado (el tipo exige los cinco) y «no aplica» pide una razón de al menos 15 caracteres, que
 * queda a la vista en el nombre de la prueba. Un componente nuevo que no la declare no pasa la revisión.
 */
export function matrizDeEstados(
  componente: string,
  casillas: Readonly<Record<EstadoDeComponente, CasillaDeEstado>>,
): void {
  describe(`${componente}: matriz de estados`, () => {
    for (const estado of ESTADOS_DE_COMPONENTE) {
      const casilla = casillas[estado];
      if (typeof casilla === "function") {
        it(estado, casilla);
      } else {
        it(`${estado}: no aplica (${casilla.noAplica})`, () => {
          expect(casilla.noAplica.trim().length).toBeGreaterThanOrEqual(15);
        });
      }
    }
  });
}

/**
 * El foco por teclado se ve: un Tab lleva el foco al elemento y el anillo (contorno sólido de 3 px o más, el de
 * `:focus-visible` de los tokens) se pinta. `anillo` es el elemento que lo dibuja si no es el mismo que recibe el
 * foco (el campo de importe lo dibuja en su fila).
 */
export async function verificarFoco(
  elemento: HTMLElement,
  anillo: Element = elemento,
): Promise<void> {
  await userEvent.tab();
  expect(document.activeElement).toBe(elemento);
  const estilo = getComputedStyle(anillo);
  expect(estilo.outlineStyle).toBe("solid");
  expect(parseFloat(estilo.outlineWidth)).toBeGreaterThanOrEqual(3);
}

/** ¿El navegador avisaría al salir ahora? (El aviso de datos sin guardar.) */
export function avisaAlSalir(): boolean {
  const evento = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(evento);
  return evento.defaultPrevented;
}
