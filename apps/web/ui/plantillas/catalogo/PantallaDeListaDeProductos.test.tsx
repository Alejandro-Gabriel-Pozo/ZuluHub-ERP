import { afterEach, describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import {
  estaAntesDeLaLista,
  verificarFoco,
  violacionesDeAccesibilidad,
} from "../../pruebas/ayudas";
import { ArmazonDeOperacion } from "../sesion/ArmazonDeOperacion";
import {
  FILTROS_POR_DEFECTO,
  armarLosFiltros,
  type FiltrosDeProductos,
} from "./filtros-de-productos";
import { armarElEnlaceDeAlta, armarLaLista, type PaginaDeLaLista } from "./modelo-de-productos";
import { armarElEnlaceDeLosCodigos } from "./modelo-de-codigos-de-producto";
import { PantallaDeListaDeProductos } from "./PantallaDeListaDeProductos";

/**
 * La lista de productos en Chromium (maqueta `productos.html`, 12/11/2026), en el celular (390 px) y en escritorio (1280 px): axe como página sin violaciones (contraste incluido),
 * nada de letra por debajo de 16 px, controles de 48 px o más, sin desborde lateral, foco visible por teclado, el formulario de filtros que manda lo que se eligió, y las marcas
 * de estado y el precio de cada tarjeta.
 */
const pagina: PaginaDeLaLista = {
  productos: [
    {
      id: "a1",
      nombre: "Milanesa napolitana",
      claseDeUso: "VENDIBLE",
      estado: "ACTIVO",
      seccion: "Platos principales",
      precio: { tipo: "EMPRESA", importe: "12345678901.50" },
    },
    {
      id: "a2",
      nombre: "Pizza muzzarella",
      claseDeUso: "VENDIBLE",
      estado: "ACTIVO",
      seccion: null,
      precio: { tipo: "SEGUN_TAMANO" },
    },
    {
      id: "a3",
      nombre: "Gaseosa de la casa de la esquina del puerto con un nombre larguísimo",
      claseDeUso: "REVENTA",
      estado: "FALTA_COMPLETAR",
      seccion: "Bebidas",
      precio: { tipo: "SIN_PRECIO" },
    },
    {
      id: "a4",
      nombre: "Harina 000",
      claseDeUso: "MATERIA_PRIMA",
      estado: "DESACTIVADO",
      seccion: null,
      precio: null,
    },
  ],
  siguiente: "0b9f6a1e-2c3d-4e5f-8a7b-9c0d1e2f3a4b:harina 000",
};

const pantalla = (
  filtros: FiltrosDeProductos = FILTROS_POR_DEFECTO,
  conPagina = pagina,
  puedeCrear = true,
  puedeEditar = false,
) => (
  <ArmazonDeOperacion
    titulo={texto({}, "catalogo.lista.titulo")}
    marca="Hotel del Lago"
    empresa="Café del Puerto"
    modulos={[]}
  >
    <PantallaDeListaDeProductos
      filtros={armarLosFiltros(filtros)}
      lista={armarLaLista(conPagina, filtros)}
      nuevo={armarElEnlaceDeAlta(puedeCrear)}
      codigos={armarElEnlaceDeLosCodigos(puedeEditar)}
    />
  </ArmazonDeOperacion>
);

const visible = (el: Element): boolean =>
  el.closest("[hidden]") === null && el.checkVisibility({ visibilityProperty: true });

/** El alto de la ventana alcanza para toda la página: la barra inferior `sticky` no tapa lo que está más abajo (axe lo contaría como control tapado). */
const ventana = (ancho: number): Promise<void> => page.viewport(ancho, ancho < 800 ? 2600 : 1600);

/** Cada texto visible llega a 16 px, cada control visible a 48 px de alto y la página no se corre hacia el costado. */
function legibleYTocable(): void {
  const chicos: string[] = [];
  for (const el of document.body.querySelectorAll<HTMLElement>("*")) {
    const tieneTexto = [...el.childNodes].some(
      (n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? "").trim() !== "",
    );
    if (!tieneTexto || !visible(el)) continue;
    const tamano = Number.parseFloat(getComputedStyle(el).fontSize);
    if (tamano < 16) chicos.push(`${el.tagName.toLowerCase()} ${tamano}px: ${el.textContent}`);
  }
  expect(chicos).toEqual([]);
  const bajos: string[] = [];
  for (const el of document.body.querySelectorAll<HTMLElement>(
    "button, a[href], select, input:not([type=hidden])",
  )) {
    if (!visible(el)) continue;
    const alto = el.getBoundingClientRect().height;
    if (alto < 48) bajos.push(`${el.tagName.toLowerCase()} ${alto}px: ${el.textContent}`);
  }
  expect(bajos).toEqual([]);
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
}

const lista = (): HTMLElement => document.body.querySelector("ul[class*=lista]") as HTMLElement;

afterEach(async () => {
  await page.viewport(390, 844);
});

describe("lista de productos", () => {
  it("en el celular: accesible como página, legible y tocable, con una tarjeta por producto", async () => {
    await ventana(390);
    await render(pantalla());
    expect(await violacionesDeAccesibilidad(document.body, { pagina: true })).toEqual([]);
    legibleYTocable();
    expect(document.body.querySelectorAll("h1")).toHaveLength(1);
    expect(lista().querySelectorAll("li")).toHaveLength(4);
  });

  it("en escritorio: accesible como página, legible y tocable, y los filtros en una fila", async () => {
    await ventana(1280);
    await render(pantalla());
    expect(await violacionesDeAccesibilidad(document.body, { pagina: true })).toEqual([]);
    legibleYTocable();
    const buscar = page.getByLabelText("Buscar").element().getBoundingClientRect();
    const clase = page.getByLabelText("¿Qué es?").element().getBoundingClientRect();
    expect(Math.abs(buscar.top - clase.top)).toBeLessThan(2);
  });

  it("cada tarjeta dice su nombre, su marca de estado solo si corresponde, su clase y su precio", async () => {
    await render(pantalla());
    const [milanesa, pizza, gaseosa, harina] = [...lista().querySelectorAll("li")].map(
      (li) => li.textContent,
    );
    expect(milanesa).toBe(
      "Milanesa napolitanaProducto vendible · Platos principales$ 12.345.678.901,50",
    );
    expect(gaseosa).toContain("Falta completar");
    expect(gaseosa).toContain("Reventa · Bebidas");
    expect(gaseosa).toContain("Sin precio");
    expect(harina).toBe("Harina 000DesactivadoMateria prima");
    // Vendible sin sección: «clase · —», y el guion no se lee (el nombre accesible dice solo la clase).
    expect(pizza).toBe("Pizza muzzarellaProducto vendible · —Según medida");
    const guion = [...lista().querySelectorAll("span[aria-hidden=true]")].filter(
      (el) => el.textContent === " · —",
    );
    expect(guion).toHaveLength(1);
    // «Activo» no lleva marca: la lista tiene exactamente dos.
    expect(lista().querySelectorAll("[data-tono]")).toHaveLength(2);
  });

  it("el nombre de cada tarjeta es un enlace a la ficha del producto, tocable (48 px o más)", async () => {
    // Alto de ventana que no deja tarjetas debajo de la barra fija de abajo: con «Nuevo producto» arriba la segunda tarjeta quedaba tapada y axe la marcaba (target-size).
    await ventana(390);
    await render(pantalla());
    const enlace = page.getByRole("link", { name: "Milanesa napolitana" }).element();
    expect(enlace.getAttribute("href")).toBe("/catalogo/productos/a1");
    expect(enlace.getBoundingClientRect().height).toBeGreaterThanOrEqual(48);
    expect(
      [...lista().querySelectorAll("li")].map((li) => li.querySelector("a")?.getAttribute("href")),
    ).toEqual([
      "/catalogo/productos/a1",
      "/catalogo/productos/a2",
      "/catalogo/productos/a3",
      "/catalogo/productos/a4",
    ]);
    expect(await violacionesDeAccesibilidad(document.body, { pagina: true })).toEqual([]);
  });

  it("los importes no desbordan y se leen con peso fuerte", async () => {
    await render(pantalla());
    const importe = [...lista().querySelectorAll<HTMLElement>("span")].find((el) =>
      /^\$ /.test(el.textContent ?? ""),
    ) as HTMLElement;
    expect(Number(getComputedStyle(importe).fontWeight)).toBeGreaterThanOrEqual(600);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  });

  it("los filtros traen su valor de la dirección y cada campo tiene su etiqueta", async () => {
    await render(pantalla({ texto: "mila", clase: "VENDIBLE", estado: "FALTA_COMPLETAR" }));
    expect((page.getByLabelText("Buscar").element() as HTMLInputElement).value).toBe("mila");
    const clase = page.getByLabelText("¿Qué es?").element() as HTMLSelectElement;
    expect(clase.value).toBe("VENDIBLE");
    expect([...clase.options].map((o) => o.textContent)).toEqual([
      "Todos",
      "Materia prima",
      "Insumo",
      "Reventa",
      "Elaborado",
      "Producto vendible",
    ]);
    const estado = page.getByLabelText("Estado").element() as HTMLSelectElement;
    expect(estado.value).toBe("FALTA_COMPLETAR");
    expect([...estado.options].map((o) => o.textContent)).toEqual([
      "Todos",
      "Activo",
      "Falta completar",
      "Desactivado",
    ]);
  });

  it("el formulario es un GET a la lista y manda lo escrito y elegido por nombre de campo", async () => {
    await render(pantalla());
    const formulario = document.querySelector("form") as HTMLFormElement;
    expect(formulario.method).toBe("get");
    expect(new URL(formulario.action).pathname).toBe("/catalogo/productos");
    expect(formulario.getAttribute("role")).toBe("search");
    let enviado: string[][] = [];
    formulario.addEventListener("submit", (evento) => {
      evento.preventDefault();
      enviado = [...new FormData(formulario)].map(([k, v]) => [
        k,
        typeof v === "string" ? v : v.name,
      ]);
    });
    await userEvent.fill(page.getByLabelText("Buscar"), "pizza");
    await userEvent.selectOptions(page.getByLabelText("¿Qué es?"), "VENDIBLE");
    await userEvent.selectOptions(page.getByLabelText("Estado"), "DESACTIVADO");
    await userEvent.click(page.getByRole("button", { name: "Aplicar filtros" }));
    expect(enviado).toEqual([
      ["texto", "pizza"],
      ["clase", "VENDIBLE"],
      ["estado", "DESACTIVADO"],
    ]);
  });

  it("sin nada elegido manda los tres campos vacíos (todos)", async () => {
    await render(pantalla());
    const formulario = document.querySelector("form") as HTMLFormElement;
    let enviado: string[][] = [];
    formulario.addEventListener("submit", (evento) => {
      evento.preventDefault();
      enviado = [...new FormData(formulario)].map(([k, v]) => [
        k,
        typeof v === "string" ? v : v.name,
      ]);
    });
    await userEvent.click(page.getByRole("button", { name: "Aplicar filtros" }));
    expect(enviado).toEqual([
      ["texto", ""],
      ["clase", ""],
      ["estado", ""],
    ]);
  });

  it("el foco por teclado se ve en «Nuevo producto», el buscador, los selectores, el botón, el nombre de cada producto y «Página siguiente»", async () => {
    await render(pantalla());
    const nuevo = page.getByRole("link", { name: "Nuevo producto" }).element() as HTMLElement;
    nuevo.focus();
    for (const siguiente of [
      page.getByLabelText("Buscar").element(),
      page.getByLabelText("¿Qué es?").element(),
      page.getByLabelText("Estado").element(),
      page.getByRole("button", { name: "Aplicar filtros" }).element(),
      ...[...lista().querySelectorAll("li a")],
      page.getByRole("link", { name: "Página siguiente" }).element(),
    ]) {
      await verificarFoco(siguiente as HTMLElement);
    }
  });

  it("«Página siguiente» lleva a la página que sigue con los mismos filtros", async () => {
    await render(pantalla({ texto: "ha", clase: "", estado: "ACTIVO" }));
    const enlace = page.getByRole("link", { name: "Página siguiente" });
    const url = new URL((enlace.element() as HTMLAnchorElement).href);
    expect(url.pathname).toBe("/catalogo/productos");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      texto: "ha",
      estado: "ACTIVO",
      despues: "0b9f6a1e-2c3d-4e5f-8a7b-9c0d1e2f3a4b:harina 000",
    });
  });

  it("en la última página no hay «Página siguiente»", async () => {
    await render(pantalla(FILTROS_POR_DEFECTO, { ...pagina, siguiente: null }));
    expect(page.getByRole("link", { name: "Página siguiente" }).elements()).toHaveLength(0);
  });

  it("«Nuevo producto» es un enlace al alta de 48 px o más; sin permiso no está", async () => {
    await ventana(390);
    await render(pantalla());
    const enlace = page.getByRole("link", { name: "Nuevo producto" });
    const el = enlace.element() as HTMLAnchorElement;
    expect(new URL(el.href).pathname).toBe("/catalogo/productos/nuevo");
    expect(el.getBoundingClientRect().height).toBeGreaterThanOrEqual(48);
  });

  it("«Códigos de producto» es un enlace de 48 px o más a la pantalla de códigos y solo está con permiso de editar (nace cerrado)", async () => {
    await ventana(390);
    await render(pantalla(FILTROS_POR_DEFECTO, pagina, true, true));
    const enlace = page.getByRole("link", { name: "Códigos de producto" });
    const el = enlace.element() as HTMLAnchorElement;
    expect(new URL(el.href).pathname).toBe("/catalogo/productos/codigos");
    expect(el.getBoundingClientRect().height).toBeGreaterThanOrEqual(48);
  });

  it("sin permiso de editar no hay «Códigos de producto», aunque pueda crear", async () => {
    await render(pantalla(FILTROS_POR_DEFECTO, pagina, true, false));
    expect(page.getByRole("link", { name: "Códigos de producto" }).elements()).toHaveLength(0);
  });

  it("«Nuevo producto» está arriba de la lista, antes de «Milanesa napolitana»", async () => {
    await render(pantalla());
    const accion = page.getByRole("link", { name: "Nuevo producto" }).element();
    const primera = page.getByText("Milanesa napolitana", { exact: true }).first().element();
    expect(estaAntesDeLaLista(accion, primera)).toBe(true);
  });

  it("sin permiso no hay «Nuevo producto»", async () => {
    await render(pantalla(FILTROS_POR_DEFECTO, pagina, false));
    expect(page.getByRole("link", { name: "Nuevo producto" }).elements()).toHaveLength(0);
  });

  it("una lista vacía dice «Sin resultados»: sin tarjetas, un solo aviso informativo y accesible", async () => {
    await ventana(390);
    await render(pantalla(FILTROS_POR_DEFECTO, { productos: [], siguiente: null }));
    expect(document.querySelector("ul[class*=lista]")).toBeNull();
    expect(document.querySelectorAll("[role=alert]")).toHaveLength(0);
    const avisos = document.querySelectorAll("[role=status]");
    expect(avisos).toHaveLength(1);
    expect(avisos[0]?.textContent).toBe("Sin resultados");
    expect(await violacionesDeAccesibilidad(document.body, { pagina: true })).toEqual([]);
  });

  it("la única acción plena es «Nuevo producto»; las demás y «Aplicar filtros» son secundarias", async () => {
    await render(pantalla(FILTROS_POR_DEFECTO, pagina, true, true));
    const variante = (nombre: string, rol: "link" | "button" = "link") =>
      page.getByRole(rol, { name: nombre }).element().getAttribute("data-variante");
    expect(variante("Nuevo producto")).toBe("primaria");
    expect(variante("Códigos de producto")).toBe("secundaria");
    expect(variante("Aplicar filtros", "button")).toBe("secundaria");
  });

  it("en el celular: «Buscar» a todo el ancho, los dos selectores en un renglón y cada precio a la derecha de su nombre", async () => {
    await ventana(390);
    await render(pantalla());
    const caja = (nombre: string) => page.getByLabelText(nombre).element().getBoundingClientRect();
    expect(Math.abs(caja("¿Qué es?").top - caja("Estado").top)).toBeLessThan(2);
    expect(caja("Buscar").width).toBeGreaterThan(caja("¿Qué es?").width + caja("Estado").width);
    for (const li of lista().querySelectorAll("li")) {
      const nombre = li.querySelector("strong") as HTMLElement;
      const clase = [...li.querySelectorAll("span")].find((el) =>
        /^(Producto|Reventa|Materia)/.test(el.textContent ?? ""),
      ) as HTMLElement;
      // La clase va debajo del nombre, sin pisarlo.
      expect(clase.getBoundingClientRect().top).toBeGreaterThanOrEqual(
        nombre.getBoundingClientRect().bottom - 1,
      );
    }
  });

  it("tocar el medio del nombre abre el producto aunque la marca de estado baje de renglón", async () => {
    await ventana(390);
    // Importe enorme y nombre corto: la columna es angosta y «Falta completar» no entra al lado del nombre.
    await render(
      pantalla(FILTROS_POR_DEFECTO, {
        productos: [
          {
            id: "m1",
            nombre: "Medialuna",
            claseDeUso: "REVENTA",
            estado: "FALTA_COMPLETAR",
            seccion: null,
            precio: { tipo: "EMPRESA", importe: "12345678901.50" },
          },
        ],
        siguiente: null,
      }),
    );
    const enlace = page.getByRole("link", { name: "Medialuna" }).element();
    const marca = lista().querySelector("[data-tono]") as HTMLElement;
    const caja = enlace.getBoundingClientRect();
    // La marca quedó debajo del nombre (es el caso que se quiere probar).
    expect(marca.getBoundingClientRect().top).toBeGreaterThan(caja.top + 8);
    const tocado = document.elementFromPoint(
      caja.left + caja.width / 2,
      caja.top + caja.height / 2,
    );
    expect(enlace.contains(tocado)).toBe(true);
  });
});
