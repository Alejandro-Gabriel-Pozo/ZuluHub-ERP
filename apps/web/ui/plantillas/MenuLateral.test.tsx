import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { abrirElMenu, violacionesDeAccesibilidad } from "../pruebas/ayudas";
import { MenuLateral, type DestinoDeOperacion } from "./MenuLateral.cliente";

const NOMBRE = "Navegación principal";
const enlace = (etiqueta: string, actual = false) => ({
  etiqueta,
  href: `/${etiqueta.toLowerCase().replaceAll(" ", "-")}`,
  actual,
});

/** El menú real: Inicio, tres áreas (Catálogo con sus grupos, algunos sin título) y Cuenta fija al pie. */
function destinos(actual: string | null): readonly DestinoDeOperacion[] {
  const e = (nombre: string) => enlace(nombre, nombre === actual);
  const area = (
    etiqueta: string,
    hoja: NonNullable<DestinoDeOperacion["hoja"]>,
  ): DestinoDeOperacion => ({
    etiqueta,
    icono: "secciones",
    href: `/${etiqueta.toLowerCase()}`,
    actual: hoja.some((g) => g.enlaces.some((x) => x.actual === true)),
    hoja,
  });
  return [
    { etiqueta: "Inicio", icono: "inicio", href: "/", actual: actual === "Inicio" },
    area("Ventas", [
      { etiqueta: "Mostrador", enlaces: [e("Vender"), e("Comprobantes")] },
      { etiqueta: null, enlaces: [e("Caja")] },
    ]),
    area("Catálogo", [
      { etiqueta: null, enlaces: [e("Productos"), e("Clasificación")] },
      { etiqueta: "Carta", enlaces: [e("Secciones"), e("Familias"), e("Portal")] },
      { etiqueta: null, enlaces: [e("Stock")] },
      { etiqueta: null, enlaces: [e("Producción"), e("Recetas")] },
    ]),
    area("Compras", [{ etiqueta: null, enlaces: [e("Compras"), e("Proveedores")] }]),
    { etiqueta: "Cuenta", icono: "cuenta", href: "/cuenta", actual: actual === "Cuenta" },
  ];
}

const armar = (actual: string | null) => (
  <MenuLateral etiquetaDeNavegacion={NOMBRE} destinos={destinos(actual)} />
);
const area = (nombre: string) =>
  page.getByRole("navigation", { name: NOMBRE }).getByRole("button", { name: nombre });
const abiertas = () =>
  page
    .getByRole("navigation", { name: NOMBRE })
    .getByRole("button", { expanded: true })
    .elements()
    .map((b) => b.textContent?.trim());

describe("MenuLateral: un solo botón, las áreas se abren de a una", () => {
  it("cerrado al cargar: el botón dice «cerrado» y nada del menú es tocable", async () => {
    await render(armar("Familias"));
    const boton = page.getByRole("button", { name: NOMBRE });
    await expect.element(boton).toHaveAttribute("aria-expanded", "false");
    await expect.element(page.getByRole("link", { name: "Productos" })).not.toBeInTheDocument();
    expect(page.getByRole("navigation", { name: NOMBRE }).elements()).toHaveLength(0);
  });

  it("al abrirlo, el área de la pantalla actual ya viene abierta y la pantalla actual, marcada", async () => {
    await render(armar("Familias"));
    await abrirElMenu();
    await expect
      .element(page.getByRole("button", { name: NOMBRE }))
      .toHaveAttribute("aria-expanded", "true");
    expect(abiertas()).toEqual(["Catálogo"]);
    await expect.element(area("Ventas")).toHaveAttribute("aria-expanded", "false");
    await expect
      .element(page.getByRole("link", { name: "Familias" }))
      .toHaveAttribute("aria-current", "page");
    await expect
      .element(page.getByRole("link", { name: "Productos" }))
      .not.toHaveAttribute("aria-current");
    // Las pantallas de las otras áreas no se ven.
    await expect.element(page.getByRole("link", { name: "Vender" })).not.toBeInTheDocument();
  });

  it("abrir otra área cierra la que estaba abierta: nunca hay dos a la vez", async () => {
    await render(armar("Familias"));
    await abrirElMenu();
    await area("Ventas").click();
    expect(abiertas()).toEqual(["Ventas"]);
    await expect.element(page.getByRole("link", { name: "Vender" })).toBeVisible();
    await expect.element(page.getByRole("link", { name: "Familias" })).not.toBeInTheDocument();
    await area("Compras").click();
    expect(abiertas()).toEqual(["Compras"]);
    await area("Catálogo").click();
    expect(abiertas()).toEqual(["Catálogo"]);
    // El estado visible es el real: lo único tocable es lo del área abierta.
    const visibles = page
      .getByRole("navigation", { name: NOMBRE })
      .getByRole("link")
      .elements()
      .map((a) => a.textContent);
    expect(visibles).toEqual([
      "Inicio",
      "Productos",
      "Clasificación",
      "Secciones",
      "Familias",
      "Portal",
      "Stock",
      "Producción",
      "Recetas",
      "Cuenta",
    ]);
  });

  it("tocar el área abierta la cierra, y tocarla otra vez la abre", async () => {
    await render(armar("Familias"));
    await abrirElMenu();
    await area("Catálogo").click();
    expect(abiertas()).toEqual([]);
    await area("Catálogo").click();
    expect(abiertas()).toEqual(["Catálogo"]);
  });

  it("un doble clic cuenta como uno: el segundo toque no revierte al primero", async () => {
    await render(armar(null));
    await abrirElMenu();
    expect(abiertas()).toEqual([]);
    await area("Ventas").dblClick();
    expect(abiertas()).toEqual(["Ventas"]);
    // Lo mismo con el botón que abre el menú.
    await page.getByRole("button", { name: NOMBRE }).dblClick();
    await expect
      .element(page.getByRole("button", { name: NOMBRE }))
      .toHaveAttribute("aria-expanded", "false");
  });

  it("varios toques rápidos y separados dejan el estado del último, sin quedar a medias", async () => {
    await render(armar("Familias"));
    await abrirElMenu();
    for (const nombre of ["Ventas", "Compras", "Catálogo", "Ventas", "Compras"]) {
      await area(nombre).click();
    }
    expect(abiertas()).toEqual(["Compras"]);
  });

  it("sin área en la pantalla actual (Inicio, Cuenta), todas vienen cerradas", async () => {
    await render(armar("Inicio"));
    await abrirElMenu();
    expect(abiertas()).toEqual([]);
    await expect
      .element(page.getByRole("link", { name: "Inicio" }))
      .toHaveAttribute("aria-current", "page");
  });

  it("cada grupo con título lo muestra, y una línea separa un grupo del siguiente", async () => {
    await render(armar("Familias"));
    await abrirElMenu();
    const titulo = page.getByText("Carta", { exact: true });
    await expect.element(titulo).toBeVisible();
    // La lista de «Carta» se nombra con su título.
    await expect
      .element(page.getByRole("list", { name: "Carta" }).getByRole("link", { name: "Familias" }))
      .toBeVisible();
    const panel = document.getElementById(
      area("Catálogo").element().getAttribute("aria-controls") ?? "",
    );
    const grupos = [...(panel?.children ?? [])];
    expect(grupos).toHaveLength(4);
    const lineas = grupos.map((g) => getComputedStyle(g).borderTopWidth);
    expect(lineas).toEqual(["0px", "1px", "1px", "1px"]);
  });

  it("Cuenta queda al pie, separada de las áreas por una línea", async () => {
    await render(armar("Familias"));
    await abrirElMenu();
    const cuenta = page.getByRole("link", { name: "Cuenta" }).element().closest("li");
    expect(cuenta).not.toBeNull();
    expect(getComputedStyle(cuenta as Element).borderTopWidth).toBe("1px");
    const items = [...(cuenta?.parentElement?.children ?? [])];
    expect(items.at(-1)).toBe(cuenta);
  });

  it("teclado: Enter y Espacio abren y cierran; Tab recorre el menú; Esc lo cierra y devuelve el foco al botón", async () => {
    await render(armar("Familias"));
    const boton = page.getByRole("button", { name: NOMBRE });
    boton.element().focus();
    await userEvent.keyboard("{Enter}");
    await expect.element(boton).toHaveAttribute("aria-expanded", "true");
    // El primer Tab desde el botón cae en el menú (va justo después en el documento).
    await userEvent.keyboard("{Tab}");
    expect(document.activeElement).toBe(page.getByRole("link", { name: "Inicio" }).element());
    await userEvent.keyboard("{Tab}");
    expect(document.activeElement).toBe(area("Ventas").element());
    await userEvent.keyboard("{Enter}");
    await expect.element(area("Ventas")).toHaveAttribute("aria-expanded", "true");
    await expect.element(area("Catálogo")).toHaveAttribute("aria-expanded", "false");
    await userEvent.keyboard(" ");
    await expect.element(area("Ventas")).toHaveAttribute("aria-expanded", "false");
    await userEvent.keyboard("{Escape}");
    await expect.element(boton).toHaveAttribute("aria-expanded", "false");
    expect(document.activeElement).toBe(boton.element());
  });

  it("tocar fuera (el velo) cierra el menú", async () => {
    await render(
      <>
        {armar("Familias")}
        <p>Contenido de la pantalla</p>
      </>,
    );
    await abrirElMenu();
    const velo = document.querySelector<HTMLElement>('button[aria-hidden="true"]');
    expect(velo).not.toBeNull();
    velo?.click();
    await expect
      .element(page.getByRole("button", { name: NOMBRE }))
      .toHaveAttribute("aria-expanded", "false");
    expect(document.querySelector('button[aria-hidden="true"]')).toBeNull();
  });

  it("si la pantalla actual cambia (navegación sin recargar), el menú se cierra y abre el área de la nueva", async () => {
    const { rerender } = await render(armar("Familias"));
    await abrirElMenu();
    await area("Compras").click();
    expect(abiertas()).toEqual(["Compras"]);
    await rerender(armar("Vender"));
    await expect
      .element(page.getByRole("button", { name: NOMBRE }))
      .toHaveAttribute("aria-expanded", "false");
    await abrirElMenu();
    expect(abiertas()).toEqual(["Ventas"]);
  });

  it("tocar una entrada cierra el menú, aunque algo frene la salida, con el foco en su botón; con Ctrl no", async () => {
    await render(armar("Familias"));
    await abrirElMenu();
    const frenar = (e: Event) => e.preventDefault();
    window.addEventListener("click", frenar);
    const tocar = (opciones: MouseEventInit) =>
      page
        .getByRole("link", { name: "Productos" })
        .element()
        .dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ...opciones }));
    const boton = page.getByRole("button", { name: NOMBRE });
    tocar({ ctrlKey: true });
    await expect.element(boton).toHaveAttribute("aria-expanded", "true");
    tocar({});
    await expect.element(boton).toHaveAttribute("aria-expanded", "false");
    expect(document.activeElement).toBe(boton.element());
    window.removeEventListener("click", frenar);
  });

  it("volver con «atrás» (la página sale del caché) no deja el menú abierto", async () => {
    await render(armar("Familias"));
    await abrirElMenu();
    window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
    await expect
      .element(page.getByRole("button", { name: NOMBRE }))
      .toHaveAttribute("aria-expanded", "false");
    await abrirElMenu();
    // Una carga común (no desde el caché) no lo toca.
    window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: false }));
    await expect
      .element(page.getByRole("button", { name: NOMBRE }))
      .toHaveAttribute("aria-expanded", "true");
  });

  it("sin violaciones de accesibilidad, cerrado y abierto, y sin desborde horizontal", async () => {
    await render(
      <>
        <header>
          <h1>Familias</h1>
          {armar("Familias")}
        </header>
        <main>
          <p>Contenido</p>
        </main>
      </>,
    );
    expect(await violacionesDeAccesibilidad(document.body, { pagina: true })).toEqual([]);
    await abrirElMenu();
    expect(await violacionesDeAccesibilidad(document.body, { pagina: true })).toEqual([]);
    expect(document.documentElement.scrollWidth <= window.innerWidth).toBe(true);
    for (const el of page.getByRole("navigation", { name: NOMBRE }).getByRole("link").elements()) {
      expect(el.getBoundingClientRect().height).toBeGreaterThanOrEqual(48);
    }
  });
});
