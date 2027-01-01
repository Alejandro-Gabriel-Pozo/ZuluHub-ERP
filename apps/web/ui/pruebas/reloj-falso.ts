import { act } from "react";
import { onTestFinished, vi } from "vitest";

/**
 * Frena SOLO `setTimeout` desde este momento, para probar una espera del producto («el segundo toque dentro de medio segundo no cuenta») sin depender de cuánto tarde la máquina entre un toque y otro.
 * Se llama justo antes del toque que abre la espera. Con el reloj frenado NO se usan las acciones ni las esperas de Vitest (`userEvent`, `locator.click()`, `expect.element`, `vi.waitFor`), que al
 * reintentar adelantan el reloj falso, ni axe (usa `setTimeout`): se toca con `tocar` y se espera con `hasta`. Previene: pruebas que fallan según el ritmo del CI.
 */
export function frenarElReloj(): void {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  onTestFinished(() => {
    vi.useRealTimers();
  });
}

/** Avanza el reloj frenado `ms` milisegundos exactos. */
export async function pasar(ms: number): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

const CUADROS_DE_TOPE = 600;

/** Espera, cuadro a cuadro de la pantalla y sin mover el reloj, a que `listo` dé verdadero. Siempre deja pasar al menos un cuadro (para que React dibuje lo que dejó el último toque). */
export async function hasta(listo: () => boolean = () => true): Promise<void> {
  for (let i = 0; i < CUADROS_DE_TOPE; i++) {
    await new Promise((seguir) => requestAnimationFrame(seguir));
    if (listo()) return;
  }
  throw new Error("Con el reloj frenado, lo esperado no llegó a pasar.");
}
