import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import type { VistaDeVidriera } from "../../../../../src/capacidades/experiencia/vidriera/vista";
import { contraste } from "../../pruebas/contraste";
import { violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { PlantillaDeVidriera } from "./PlantillaDeVidriera.cliente";
import {
  CON_OPCIONES_DESCRITAS,
  GUIA_DE_PRUEBA,
  SIN_GUIA_DE_PRUEBA,
  TEXTOS,
  vidrieraDePrueba,
} from "./datosDePrueba";

/**
 * La descripción por opción y la guía de opciones (dueño, 02/12/2026, «Sí a las 4»; maqueta aprobada): la tarjeta de un plato lleva una línea breve bajo cada opción y, si la empresa tiene guía,
 * un enlace; la guía es una página de solo lectura con los grupos y sus opciones; el índice del Libro suma una fila que la abre. Sin guía todo queda como estaba.
 */

const URL_INICIAL = window.location.href;
const PORTAL = { href: "/portal/hotel", texto: "← PORTAL" };
const ENLACE = "¿No conocés alguna? Ver la guía";

afterEach(async () => {
  vi.restoreAllMocks();
  window.history.replaceState(null, "", URL_INICIAL);
  Reflect.deleteProperty(navigator, "connection");
  await page.viewport(390, 844);
});

function entorno() {
  vi.spyOn(performance, "now").mockReturnValue(400);
  Object.defineProperty(navigator, "connection", {
    configurable: true,
    value: { saveData: false, effectiveType: "4g" },
  });
}

const libro = (resto: Parameters<typeof vidrieraDePrueba>[0] = {}): VistaDeVidriera =>
  vidrieraDePrueba({
    modelo: "LIBRO",
    cantidad: 12,
    propios: [CON_OPCIONES_DESCRITAS],
    guia: GUIA_DE_PRUEBA,
    ...resto,
  });

async function abrir(vista: VistaDeVidriera = libro()) {
  await render(<PlantillaDeVidriera vista={vista} textos={TEXTOS} alPortal={PORTAL} />);
}

const raiz = () => document.querySelector("[data-pagina-actual]") as HTMLElement;
const paginaActual = () => raiz().dataset["paginaActual"];
const dialogo = () => document.querySelector("dialog[open]") as HTMLDialogElement;
const guiaEnPantalla = () => document.querySelector<HTMLElement>("[data-guia]");
const enlacesALaGuia = () => document.querySelectorAll("[data-guia-enlace]");

async function irALaPrimeraSeccion() {
  await userEvent.click(page.getByRole("button", { name: "Siguiente" }));
  await userEvent.click(page.getByRole("link", { name: /^01 / }));
  await vi.waitFor(() => {
    expect(paginaActual()).toBe("seccion");
  });
}

async function abrirLaTarjeta() {
  await irALaPrimeraSeccion();
  await userEvent.click(page.getByRole("link", { name: "Milanesa a la napolitana" }));
  await expect.element(page.getByRole("dialog")).toBeVisible();
}

describe("tarjeta del plato: descripción por opción", () => {
  it("cada opción con descripción la muestra bajo su nombre; la que no tiene se lee solo por el nombre", async () => {
    entorno();
    await abrir();
    await abrirLaTarjeta();
    const renglon = (nombre: string) =>
      [...dialogo().querySelectorAll("li")].find((li) =>
        li.textContent?.startsWith(nombre),
      ) as HTMLElement;
    expect(renglon("Papas fritas").textContent).toContain("Bastones, fritas en aceite de girasol.");
    expect(renglon("Barbacoa").textContent).toContain("Ahumada, con un toque dulce.");
    expect(renglon("Rosa").textContent).toContain("Tomate y crema.");
    // «Puré» no tiene: nada más que su nombre, sin renglón vacío ni «Sin descripción».
    expect(renglon("Puré").children).toHaveLength(1);
    expect(renglon("Puré").textContent).toBe("Puré");
    // La descripción va debajo del nombre, no a su lado.
    const nombre = renglon("Rosa").children[0]?.getBoundingClientRect() as DOMRect;
    const descripcion = renglon("Rosa").children[1]?.getBoundingClientRect() as DOMRect;
    expect(descripcion.top).toBeGreaterThanOrEqual(nombre.bottom - 1);
  });

  it("el enlace a la guía aparece UNA vez, debajo del último grupo con descripciones, y no debajo de los adicionales", async () => {
    entorno();
    await abrir();
    await abrirLaTarjeta();
    expect(enlacesALaGuia()).toHaveLength(1);
    const enlace = enlacesALaGuia()[0] as HTMLElement;
    expect(enlace.textContent).toContain(ENLACE);
    const grupo = enlace.closest("section") as HTMLElement;
    expect(grupo.querySelector("h3")?.textContent).toBe("Salsa");
    // Debajo del grupo, antes de «Para sumar».
    const adicionales = [...dialogo().querySelectorAll("section")].find(
      (s) => s.querySelector("h3")?.textContent === "Para sumar",
    ) as HTMLElement;
    expect(enlace.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      adicionales.getBoundingClientRect().top + 1,
    );
    expect(enlace.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
  });

  it("sin guía (la empresa no cargó descripciones) no hay enlace, aunque el plato tenga una descripción suelta", async () => {
    entorno();
    await abrir(libro({ guia: SIN_GUIA_DE_PRUEBA }));
    await abrirLaTarjeta();
    expect(enlacesALaGuia()).toHaveLength(0);
    expect(dialogo().textContent).not.toContain(ENLACE);
  });

  it("un plato sin ninguna descripción de opción no tiene enlace aunque la empresa tenga guía", async () => {
    entorno();
    await abrir(
      libro({ propios: [{ ...CON_OPCIONES_DESCRITAS, obligatorios: [], adicionales: [] }] }),
    );
    await abrirLaTarjeta();
    expect(enlacesALaGuia()).toHaveLength(0);
  });

  it("en la Lista las descripciones se ven pero no hay enlace (la guía es del Libro)", async () => {
    entorno();
    await render(
      <PlantillaDeVidriera vista={libro({ modelo: "LISTA" })} textos={TEXTOS} alPortal={null} />,
    );
    await userEvent.click(page.getByRole("link", { name: /^Milanesa a la napolitana/ }));
    await expect.element(page.getByRole("dialog")).toBeVisible();
    expect(dialogo().textContent).toContain("Tomate y crema.");
    expect(enlacesALaGuia()).toHaveLength(0);
  });

  it("abierta desde el Libro la tarjeta es oscura; en la Lista sigue clara", async () => {
    entorno();
    await abrir();
    await abrirLaTarjeta();
    await vi.waitFor(() => {
      expect(getComputedStyle(dialogo()).opacity).toBe("1");
    });
    expect(getComputedStyle(dialogo()).backgroundColor).toBe("rgb(24, 24, 24)");
    expect(getComputedStyle(dialogo()).color).toBe("rgb(245, 239, 226)");
    const primaria = dialogo().querySelector('[data-variante="primaria"]') as HTMLElement;
    expect(getComputedStyle(primaria).borderColor).toBe("rgb(152, 189, 188)");
    expect(getComputedStyle(primaria).backgroundColor).toBe("rgba(0, 0, 0, 0)");
    expect(getComputedStyle(enlacesALaGuia()[0] as Element).color).toBe("rgb(152, 189, 188)");
  });

  it("la tarjeta oscura sin violaciones de axe y con los textos a 7:1", async () => {
    entorno();
    await abrir();
    await abrirLaTarjeta();
    await vi.waitFor(() => {
      expect(getComputedStyle(dialogo()).opacity).toBe("1");
    });
    expect(await violacionesDeAccesibilidad(document.body, { pagina: true })).toEqual([]);
    const fondo = "#181818";
    for (const color of ["#f5efe2", "#cfc8b8", "#98bdbc", "#b4d4d3"]) {
      expect(contraste(color, fondo)).toBeGreaterThanOrEqual(7);
    }
  });
});

describe("la guía de opciones", () => {
  async function abrirLaGuiaDesdeLaTarjeta() {
    await abrirLaTarjeta();
    await userEvent.click(page.getByRole("button", { name: ENLACE }));
    await vi.waitFor(() => {
      expect(guiaEnPantalla()).not.toBeNull();
    });
  }

  it("muestra el título, cada grupo y cada opción con su descripción, tal como llegan ordenadas; el foco queda en el título", async () => {
    entorno();
    await abrir();
    await abrirLaGuiaDesdeLaTarjeta();
    const guia = guiaEnPantalla() as HTMLElement;
    expect(guia.querySelector("h2")?.textContent).toBe("Guía de la carta");
    expect(guia.querySelector("h2 + p")?.textContent).toBe(
      "Salsas, guarniciones, aderezos y otras preparaciones",
    );
    await vi.waitFor(() => {
      expect(document.activeElement).toBe(guia.querySelector("h2"));
    });
    expect([...guia.querySelectorAll("h3")].map((h) => h.textContent)).toEqual([
      "Guarnición",
      "Salsa",
    ]);
    expect([...guia.querySelectorAll("li p:first-child")].map((p) => p.textContent)).toEqual([
      "Ensalada mixta",
      "Papas fritas",
      "Barbacoa",
      "Rosa",
    ]);
    expect(guia.textContent).toContain("Tomate y crema.");
    // Solo lectura: nada que se llene ni se mande.
    expect(guia.querySelectorAll("input, textarea, select, form")).toHaveLength(0);
    // La barra «← PORTAL» sigue arriba.
    await expect.element(page.getByRole("link", { name: "← PORTAL" })).toBeVisible();
    // Y la tarjeta se cerró.
    expect(document.querySelector("dialog[open]")).toBeNull();
  });

  it("«Volver a la carta» desde una guía abierta en la tarjeta vuelve a la tarjeta del mismo plato", async () => {
    entorno();
    await abrir();
    await abrirLaGuiaDesdeLaTarjeta();
    await userEvent.click(page.getByRole("button", { name: "Volver a la carta" }));
    await vi.waitFor(() => {
      expect(guiaEnPantalla()).toBeNull();
    });
    await expect
      .element(page.getByRole("dialog", { name: "Milanesa a la napolitana" }))
      .toBeVisible();
  });

  it("«Atrás» del navegador hace lo mismo que «Volver a la carta»", async () => {
    entorno();
    await abrir();
    await abrirLaGuiaDesdeLaTarjeta();
    window.history.back();
    await vi.waitFor(() => {
      expect(guiaEnPantalla()).toBeNull();
    });
    await expect
      .element(page.getByRole("dialog", { name: "Milanesa a la napolitana" }))
      .toBeVisible();
  });

  it("el índice suma una fila sin número que la abre; «Volver» deja el índice donde estaba y con el foco en la fila", async () => {
    entorno();
    await abrir();
    await userEvent.click(page.getByRole("button", { name: "Siguiente" }));
    await vi.waitFor(() => {
      expect(paginaActual()).toBe("indice");
    });
    const filas = [...raiz().querySelectorAll('[data-pagina="indice"] ol li')];
    expect(filas).toHaveLength(7);
    expect(filas[6]?.textContent).toContain("Guía de la carta");
    expect(filas[6]?.textContent).not.toMatch(/\d/);
    // El contador no cambia: la guía no es una página del carrusel.
    expect(document.querySelector('[role="status"]')?.textContent).toBe("2 / 8");
    await userEvent.click(page.getByRole("link", { name: "Guía de la carta" }));
    await vi.waitFor(() => {
      expect(guiaEnPantalla()).not.toBeNull();
    });
    await userEvent.click(page.getByRole("button", { name: "Volver a la carta" }));
    await vi.waitFor(() => {
      expect(guiaEnPantalla()).toBeNull();
    });
    expect(paginaActual()).toBe("indice");
    expect((document.activeElement as HTMLElement).textContent).toContain("Guía de la carta");
  });

  it("sin guía el índice queda exactamente como antes: ninguna fila de más", async () => {
    entorno();
    await abrir(libro({ guia: SIN_GUIA_DE_PRUEBA }));
    await userEvent.click(page.getByRole("button", { name: "Siguiente" }));
    await vi.waitFor(() => {
      expect(paginaActual()).toBe("indice");
    });
    expect(raiz().querySelectorAll('[data-pagina="indice"] ol li')).toHaveLength(6);
    expect(page.getByText("Guía de la carta").elements()).toHaveLength(0);
  });

  it("con la guía abierta las flechas del teclado no pasan de página del Libro que quedó debajo, y lo de abajo es inerte", async () => {
    entorno();
    await abrir();
    await userEvent.click(page.getByRole("button", { name: "Siguiente" }));
    await userEvent.click(page.getByRole("link", { name: "Guía de la carta" }));
    await vi.waitFor(() => {
      expect(guiaEnPantalla()).not.toBeNull();
    });
    await userEvent.keyboard("{ArrowRight}");
    expect(paginaActual()).toBe("indice");
    expect(raiz().querySelector('[class*="cuerpo"]')?.hasAttribute("inert")).toBe(true);
    expect(raiz().querySelector('[class*="barra"]')?.hasAttribute("inert")).toBe(true);
  });
});

/** Una guía larga: seis grupos de seis opciones (para que no entre en ninguna pantalla). */
const GUIA_LARGA = {
  grupos: Array.from({ length: 6 }, (_, g) => ({
    titulo: `Grupo ${g + 1}`,
    opciones: Array.from({ length: 6 }, (_, o) => ({
      nombre: `Opción ${g + 1}-${o + 1}`,
      descripcion: "Una descripción breve que puede ocupar un renglón o dos según el ancho.",
    })),
  })),
};

const PANTALLAS = [
  [320, 568],
  [360, 640],
  [390, 844],
  [1280, 800],
] as const;

describe.each(PANTALLAS)("tarjeta y guía en %i × %i", (ancho, alto) => {
  async function preparar(guia = GUIA_DE_PRUEBA) {
    await page.viewport(ancho, alto);
    entorno();
    await abrir(libro({ guia }));
  }

  it("la tarjeta con descripciones no desborda hacia los costados y se recorre entera bajando", async () => {
    await preparar();
    await abrirLaTarjeta();
    await vi.waitFor(() => {
      expect(getComputedStyle(dialogo()).opacity).toBe("1");
    });
    expect(dialogo().scrollWidth).toBeLessThanOrEqual(dialogo().clientWidth);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    // Todo alcanzable: el enlace queda a la vista al bajar y los botones del pie miden 44 px o más.
    (enlacesALaGuia()[0] as HTMLElement).scrollIntoView();
    const caja = (enlacesALaGuia()[0] as HTMLElement).getBoundingClientRect();
    expect(caja.top).toBeGreaterThanOrEqual(0);
    expect(caja.bottom).toBeLessThanOrEqual(window.innerHeight);
    for (const b of dialogo().querySelectorAll<HTMLElement>("button")) {
      const r = b.getBoundingClientRect();
      expect(r.height, b.textContent ?? "").toBeGreaterThanOrEqual(44);
    }
  });

  it("la guía no desborda hacia los costados, se recorre entera con riel y degradé, y «Volver» mide 44 px o más", async () => {
    await preparar(GUIA_LARGA);
    await userEvent.click(page.getByRole("button", { name: "Siguiente" }));
    await userEvent.click(page.getByRole("link", { name: "Guía de la carta" }));
    await vi.waitFor(() => {
      expect(guiaEnPantalla()).not.toBeNull();
    });
    const guia = guiaEnPantalla() as HTMLElement;
    const hoja = guia.querySelector('[class*="guiaHoja"]') as HTMLElement;
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    expect(hoja.scrollWidth).toBeLessThanOrEqual(hoja.clientWidth + 1);
    const riel = guia.querySelector('[class*="guiaRiel"]') as HTMLElement;
    const degrade = guia.querySelector('[class*="guiaDegrade"]') as HTMLElement;
    await vi.waitFor(() => {
      expect(riel.dataset["activo"]).toBe("si");
    });
    expect(degrade.dataset["activo"]).toBe("si");
    hoja.scrollTop = hoja.scrollHeight;
    await vi.waitFor(() => {
      expect(degrade.dataset["activo"]).toBe("no");
    });
    // La última opción quedó entera sobre la barra de abajo.
    const ultima = [...hoja.querySelectorAll("li")].at(-1) as HTMLElement;
    const barra = guia.querySelector('[class*="guiaBarra"]') as HTMLElement;
    expect(ultima.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      barra.getBoundingClientRect().top + 1,
    );
    const volver = page
      .getByRole("button", { name: "Volver a la carta" })
      .element()
      .getBoundingClientRect();
    expect(volver.height).toBeGreaterThanOrEqual(44);
    expect(volver.width).toBeGreaterThanOrEqual(44);
  });

  it("la guía sin violaciones de axe y la hoja se enfoca con el teclado", async () => {
    await preparar();
    await userEvent.click(page.getByRole("button", { name: "Siguiente" }));
    await userEvent.click(page.getByRole("link", { name: "Guía de la carta" }));
    await vi.waitFor(() => {
      expect(guiaEnPantalla()).not.toBeNull();
    });
    expect(await violacionesDeAccesibilidad(document.body, { pagina: true })).toEqual([]);
    expect(
      (guiaEnPantalla() as HTMLElement)
        .querySelector('[class*="guiaHoja"]')
        ?.getAttribute("tabindex"),
    ).toBe("0");
  });

  it("el índice con la fila de la guía no desborda y sigue sin violaciones de axe", async () => {
    await preparar();
    await userEvent.click(page.getByRole("button", { name: "Siguiente" }));
    await vi.waitFor(() => {
      expect(paginaActual()).toBe("indice");
    });
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    const fila = page.getByRole("link", { name: "Guía de la carta" }).element();
    expect(fila.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    expect(await violacionesDeAccesibilidad(document.body, { pagina: true })).toEqual([]);
  });
});
