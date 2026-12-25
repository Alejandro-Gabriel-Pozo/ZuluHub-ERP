import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { violacionesDeAccesibilidad } from "../pruebas/ayudas";
import { AvisoDeCambiosSinGuardar, hayCambios } from "./AvisoDeCambiosSinGuardar.cliente";

/**
 * El aviso de datos sin guardar en Chromium: con cambios, un enlace de la app abre el cuadro y el navegador avisa al descargar; sin cambios no pasa nada; al guardar se apaga; «Salir sin guardar» va
 * adonde llevaba el enlace y no vuelve a preguntar. Lo que el navegador no puede cubrir (iPhone, selector de aplicaciones) no se prueba acá.
 */
const TITULO = "Hay cambios sin guardar";
const abierto = () => document.querySelector("dialog")?.open ?? false;

/** ¿El navegador avisaría al descargar la página ahora? */
function avisaAlDescargar(): boolean {
  const evento = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(evento);
  return evento.defaultPrevented;
}

/** Toca el enlace sin dejar que la prueba navegue; dice si la app lo había frenado. */
function tocar(selector: string, opciones: MouseEventInit = {}): boolean {
  let frenado = false;
  const frenar = (evento: Event) => {
    frenado = evento.defaultPrevented;
    evento.preventDefault();
  };
  window.addEventListener("click", frenar);
  const enlace = document.querySelector(selector) as HTMLElement;
  const evento = new MouseEvent("click", { bubbles: true, cancelable: true, ...opciones });
  enlace.dispatchEvent(evento);
  window.removeEventListener("click", frenar);
  // Frenado por la app: el evento no llega a `window`.
  return frenado || evento.defaultPrevented;
}

const pantalla = (conCambios: boolean, irA = vi.fn()) => (
  <>
    <a id="salir" href="/otra-pantalla">
      Otra pantalla
    </a>
    <a id="aparte" href="/otra-pantalla" target="_blank" rel="noreferrer">
      En otra pestaña
    </a>
    <a id="ancla" href="#seccion">
      Ancla
    </a>
    <a id="correo" href="mailto:alguien@ejemplo.test">
      Correo
    </a>
    <AvisoDeCambiosSinGuardar hayCambios={conCambios} irA={irA} />
  </>
);

afterEach(async () => {
  await page.viewport(390, 844);
});

describe("hayCambios", () => {
  it("compara todos los valores; volver a escribir lo mismo no es un cambio", () => {
    const inicial = { importe: "", motivo: "" };
    expect(hayCambios({ importe: "", motivo: "" }, inicial)).toBe(false);
    expect(hayCambios({ importe: "1", motivo: "" }, inicial)).toBe(true);
    expect(hayCambios({ importe: "", motivo: " " }, inicial)).toBe(true);
  });
});

describe("hayCambios en profundidad (renglones)", () => {
  const renglon = (id: number, cantidad: string) => ({ id, cantidad });
  const inicial = { renglones: [renglon(1, "2"), renglon(2, "3")], lineas: {}, total: "" };

  it.each([
    ["agregar un renglón", { ...inicial, renglones: [...inicial.renglones, renglon(3, "")] }],
    ["quitar un renglón", { ...inicial, renglones: [renglon(1, "2")] }],
    ["reordenar", { ...inicial, renglones: [renglon(2, "3"), renglon(1, "2")] }],
    ["escribir en una línea", { ...inicial, lineas: { 1: { precio: "10" } } }],
    [
      "el mismo importe escrito distinto: el texto se compara tal cual",
      { ...inicial, total: "10.50" },
    ],
  ])("%s es un cambio", (_nombre, valores) => {
    expect(hayCambios<Record<string, unknown>>(valores, inicial)).toBe(true);
  });

  it("«10.50» y «10.5» son textos distintos", () => {
    expect(hayCambios({ total: "10.50" }, { total: "10.5" })).toBe(true);
  });

  it("deshacer vuelve al inicial: mismo contenido, borrar lo escrito en una línea y el orden de las claves no cuentan", () => {
    const vuelta = {
      total: "",
      lineas: { 1: { precio: "" }, 2: {} },
      renglones: [{ cantidad: "2", id: 1 }, renglon(2, "3")],
    };
    expect(hayCambios<Record<string, unknown>>(vuelta, inicial)).toBe(false);
  });
});

describe("AvisoDeCambiosSinGuardar", () => {
  it("sin cambios no avisa ni frena ningún enlace", async () => {
    await render(pantalla(false));
    expect(avisaAlDescargar()).toBe(false);
    expect(tocar("#salir")).toBe(true); // lo frenó la prueba, no la app
    expect(abierto()).toBe(false);
  });

  it.each([390, 1280])(
    "con cambios (%i px): el navegador avisa y el enlace abre el cuadro, sin violaciones de accesibilidad",
    async (ancho) => {
      await page.viewport(ancho, 800);
      await render(pantalla(true));
      expect(avisaAlDescargar()).toBe(true);
      tocar("#salir");
      await expect.element(page.getByRole("heading", { name: TITULO })).toBeVisible();
      await expect
        .element(page.getByText("Si salís ahora se pierde lo que escribiste."))
        .toBeVisible();
      expect(document.activeElement).toBe(page.getByRole("heading", { name: TITULO }).element());
      expect(await violacionesDeAccesibilidad(document.body, { pagina: true })).toEqual([]);
    },
  );

  it("«Seguir editando» y Escape cierran sin salir, con el foco a la vista", async () => {
    const irA = vi.fn();
    await render(pantalla(true, irA));
    tocar("#salir");
    const seguir = page.getByRole("button", { name: "Seguir editando" });
    await expect.element(seguir).toBeVisible();
    // Teclado: título → «Cerrar» → «Seguir editando» → «Salir sin guardar», con el foco a la vista.
    await userEvent.tab();
    await userEvent.tab();
    expect(document.activeElement).toBe(seguir.element());
    expect(getComputedStyle(seguir.element()).outlineStyle).toBe("solid");
    await userEvent.tab();
    expect(document.activeElement?.textContent).toBe("Salir sin guardar");
    await userEvent.click(seguir);
    await vi.waitFor(() => expect(abierto()).toBe(false));
    tocar("#salir");
    await vi.waitFor(() => expect(abierto()).toBe(true));
    await userEvent.keyboard("{Escape}");
    await vi.waitFor(() => expect(abierto()).toBe(false));
    expect(irA).not.toHaveBeenCalled();
    expect(avisaAlDescargar()).toBe(true);
  });

  it("«Salir sin guardar» va adonde llevaba el enlace y el navegador no pregunta de nuevo", async () => {
    const irA = vi.fn();
    await render(pantalla(true, irA));
    tocar("#salir");
    await userEvent.click(page.getByRole("button", { name: "Salir sin guardar" }));
    expect(irA).toHaveBeenCalledExactlyOnceWith(`${window.location.origin}/otra-pantalla`);
    expect(avisaAlDescargar()).toBe(false);
  });

  it.each([
    ["#aparte", {}],
    ["#ancla", {}],
    ["#correo", {}],
    ["#salir", { ctrlKey: true }],
    ["#salir", { button: 1 }],
  ])("lo que no saca de la pantalla no abre el cuadro: %s %o", async (selector, opciones) => {
    await render(pantalla(true));
    tocar(selector, opciones);
    expect(abierto()).toBe(false);
  });

  it("al guardar (ya no hay cambios) se apaga y el cuadro se cierra", async () => {
    const vista = await render(pantalla(true));
    tocar("#salir");
    await vi.waitFor(() => expect(abierto()).toBe(true));
    await vista.rerender(pantalla(false));
    await vi.waitFor(() => expect(abierto()).toBe(false));
    expect(avisaAlDescargar()).toBe(false);
  });

  it("con dos formularios con datos, después de «Salir sin guardar» ninguno vuelve a preguntar", async () => {
    const irA = vi.fn();
    await render(
      <>
        <a id="salir" href="/otra-pantalla">
          Otra pantalla
        </a>
        <AvisoDeCambiosSinGuardar hayCambios irA={irA} />
        <AvisoDeCambiosSinGuardar hayCambios irA={irA} />
      </>,
    );
    tocar("#salir");
    await userEvent.click(page.getByRole("button", { name: "Salir sin guardar" }));
    expect(irA).toHaveBeenCalledTimes(1);
    expect(avisaAlDescargar()).toBe(false);
  });
});
