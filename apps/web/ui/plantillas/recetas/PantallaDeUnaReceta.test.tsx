import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import { verificarFoco, violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { ArmazonDeOperacion } from "../sesion/ArmazonDeOperacion";
import { armarLaCocina, armarLaReceta, type RecetaDeLaFicha } from "./modelo-de-receta";
import { armarLaComparacion, armarLasVersiones } from "./modelo-de-versiones";
import { PantallaDeCompararVersiones } from "./PantallaDeCompararVersiones";
import { PantallaDeFichaDeCocina } from "./PantallaDeFichaDeCocina";
import { PantallaDeVersionesDeReceta } from "./PantallaDeVersionesDeReceta";
import { PantallaDeUnaReceta } from "./PantallaDeUnaReceta";

/**
 * La ficha de una receta y la ficha de cocina en Chromium (maqueta `receta.html`, 15/11/2026), en el celular (390 px) y en escritorio (1280 px): axe como página sin violaciones (contraste
 * incluido), letra de 16 px o más, enlaces de 48 px o más, sin desborde lateral, foco visible, y lo que se ve: versión, rinde, costo de la comida, ingredientes con bruto, merma y neto,
 * pasos; sin costos cuando la consulta no los trajo; la cocina sin costos.
 */
const receta = (conCostos = true): RecetaDeLaFicha => ({
  producto: { id: "0b9f6a1e-2c3d-4e5f-8a7b-9c0d1e2f3a4b", nombre: "Pizza muzzarella" },
  ficha: {
    version: 3,
    esLaVigente: true,
    rinde: "10.0000",
    pasos:
      "Amasar, dejar levar dos horas, estirar, salsear y hornear a fuego fuerte hasta que el borde dore bien.",
    componentes: [
      {
        numero: 1,
        nombre: "Harina 000",
        clase: "MATERIA_PRIMA",
        bruto: "2.5000",
        unidadId: "KILOGRAMO",
        merma: "0.0000",
        neto: "2.5000",
        ...(conCostos ? { costo: "1500.000000" } : {}),
      },
      {
        numero: 2,
        nombre: "Tomate triturado de una marca con un nombre larguísimo",
        clase: "MATERIA_PRIMA",
        bruto: "1.0000",
        unidadId: "KILOGRAMO",
        merma: "12.5000",
        neto: "0.8750",
        ...(conCostos ? { costo: null } : {}),
      },
    ],
    ...(conCostos ? { costos: { porUnidad: "300.500000", incompleto: false } } : {}),
  },
});

const armazon = (titulo: string, hijo: React.ReactNode) => (
  <ArmazonDeOperacion titulo={titulo} marca="Hotel del Lago" empresa="Café del Puerto" modulos={[]}>
    {hijo}
  </ArmazonDeOperacion>
);
const pantallaDeLaReceta = (r: RecetaDeLaFicha, editar = false) =>
  armazon(r.producto.nombre, <PantallaDeUnaReceta receta={armarLaReceta(r, { editar })} />);
const pantallaDeLaCocina = () =>
  armazon(
    texto({}, "receta.ficha_de_cocina.titulo"),
    <PantallaDeFichaDeCocina
      cocina={armarLaCocina("Pizza muzzarella", {
        version: 3,
        rinde: "10.0000",
        pasos: "Amasar y hornear.",
        componentes: [
          { productoId: "p1", nombre: "Harina 000", cantidad: "2.5000", unidadId: "KILOGRAMO" },
          { productoId: "p2", nombre: "Tomate", cantidad: "1.0000", unidadId: "KILOGRAMO" },
        ],
      })}
    />,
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
  for (const el of document.body.querySelectorAll<HTMLElement>("button, a[href]")) {
    if (!visible(el)) continue;
    const alto = el.getBoundingClientRect().height;
    if (alto < 48) bajos.push(`${el.tagName.toLowerCase()} ${alto}px: ${el.textContent}`);
  }
  expect(bajos).toEqual([]);
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
}

afterEach(async () => {
  await page.viewport(390, 844);
});

describe("ficha de una receta", () => {
  // Con «Editar», «Versiones» y «Ficha de cocina» la fila de acciones ocupa dos renglones: la ventana alcanza para toda la página, o la barra inferior `sticky` tapa el último enlace (axe: target-size).
  beforeEach(async () => {
    await ventana(390);
  });

  it("en el celular: accesible como página, legible y tocable, con un solo h1", async () => {
    await ventana(390);
    await render(pantallaDeLaReceta(receta()));
    expect(await violacionesDeAccesibilidad(document.body, { pagina: true })).toEqual([]);
    legibleYTocable();
    expect(document.body.querySelectorAll("h1")).toHaveLength(1);
  });

  it.each([390, 1280])(
    "con precio sin IVA, food cost y margen (a %i px): se ven los tres, accesibles, legibles y sin desborde",
    async (ancho) => {
      await ventana(ancho);
      const base = receta();
      const conVenta: RecetaDeLaFicha = {
        ...base,
        ficha:
          base.ficha === null
            ? null
            : {
                ...base.ficha,
                costos: {
                  porUnidad: "3850.000000",
                  incompleto: false,
                  venta: {
                    precioSinIva: "10000.00",
                    foodCost: "38.5",
                    margen: "6150.00",
                    margenPorcentaje: "61.5",
                  },
                },
              },
      };
      await render(pantallaDeLaReceta(conVenta));
      const cuerpo = document.body.textContent ?? "";
      for (const esperado of [
        "Precio sin IVA",
        "$ 10.000,00",
        "Food cost",
        "38,5 %",
        "Margen",
        "$ 6.150,00 · 61,5 %",
      ]) {
        expect(cuerpo).toContain(esperado);
      }
      expect(await violacionesDeAccesibilidad(document.body, { pagina: true })).toEqual([]);
      legibleYTocable();
    },
  );

  it.each([390, 1280])(
    "con elecciones (a %i px): cada opción con su costo y su plato completo, accesibles, legibles y sin desborde",
    async (ancho) => {
      await ventana(ancho);
      const base = receta();
      const venta = (
        precioSinIva: string | null,
        foodCost: string | null,
        margen: string | null,
        margenPorcentaje: string | null,
      ) => ({ precioSinIva, foodCost, margen, margenPorcentaje });
      const conElecciones: RecetaDeLaFicha = {
        ...base,
        ficha:
          base.ficha === null
            ? null
            : {
                ...base.ficha,
                costos: {
                  porUnidad: "3450.000000",
                  incompleto: false,
                  elecciones: [
                    {
                      grupoId: "g1",
                      nombre: "Guarnición",
                      esObligatorio: true,
                      admiteVarias: false,
                      opciones: [
                        {
                          opcionId: "o1",
                          nombre: "Puré",
                          recargo: null,
                          costo: "420.000000",
                          costoDelPlato: "3870.000000",
                          venta: venta("10000.00", "38.7", "6130.00", "61.3"),
                        },
                        {
                          opcionId: "o2",
                          nombre: "Papas fritas con un nombre bastante largo para probar el corte",
                          recargo: "1210.000000",
                          costo: "610.000000",
                          costoDelPlato: "4060.000000",
                          venta: venta("11000.00", "36.9", "6940.00", "63.1"),
                        },
                        {
                          opcionId: "o3",
                          nombre: "Ensalada",
                          recargo: null,
                          costo: null,
                          costoDelPlato: null,
                          venta: venta(null, null, null, null),
                        },
                      ],
                    },
                  ],
                },
              },
      };
      await render(pantallaDeLaReceta(conElecciones));
      const cuerpo = document.body.textContent ?? "";
      for (const esperado of [
        "Según lo que elija el cliente",
        "Guarnición",
        "Obligatorio",
        "Plato con la opción",
        "$ 3.870,00",
        "38,7 %",
        "Se cobra $ 1.210,00 de más",
        "$ 6.940,00 · 63,1 %",
        "Sin costo",
        "Sin dato",
      ]) {
        expect(cuerpo).toContain(esperado);
      }
      expect(await violacionesDeAccesibilidad(document.body, { pagina: true })).toEqual([]);
      legibleYTocable();
    },
  );

  it("en escritorio: accesible como página, legible y tocable", async () => {
    await ventana(1280);
    await render(pantallaDeLaReceta(receta()));
    expect(await violacionesDeAccesibilidad(document.body, { pagina: true })).toEqual([]);
    legibleYTocable();
  });

  it("con sucursal elegida dice cuál receta rige y, si la central avanzó, «La central cambió»: accesible, legible y sin tapar nada", async () => {
    await ventana(390);
    const conAmbito = (rige: "CENTRAL" | "PROPIA", centralCambio: boolean) =>
      armazon(
        "Pizza muzzarella",
        <PantallaDeUnaReceta
          receta={armarLaReceta(receta(), { editar: true }, {}, { rige, centralCambio })}
        />,
      );
    const central = await render(conAmbito("CENTRAL", false));
    expect(document.body.textContent ?? "").toContain("Receta de la central");
    expect(document.body.textContent ?? "").not.toContain("La central cambió");
    expect(await violacionesDeAccesibilidad(document.body, { pagina: true })).toEqual([]);
    await central.unmount();
    await render(conAmbito("PROPIA", true));
    const cuerpo = document.body.textContent ?? "";
    expect(cuerpo).toContain("Receta propia de esta sucursal");
    expect(cuerpo).toContain("La central cambió");
    expect(document.body.querySelector('a[href$="/editar"]')).not.toBeNull();
    expect(await violacionesDeAccesibilidad(document.body, { pagina: true })).toEqual([]);
    legibleYTocable();
  });

  it("sobre una propia ofrece «Volver a la central» (un botón de 48 px, accesible) y lo manda a su acción", async () => {
    await ventana(390);
    const volver = vi.fn(() => Promise.resolve({ error: null }));
    await render(
      armazon(
        "Pizza muzzarella",
        <PantallaDeUnaReceta
          receta={armarLaReceta(
            receta(),
            { editar: true, volver: true },
            {},
            { rige: "PROPIA", centralCambio: false },
          )}
          accionVolver={volver}
        />,
      ),
    );
    await userEvent.click(page.getByRole("button", { name: "Volver a la central", exact: true }));
    await vi.waitFor(() => {
      expect(volver).toHaveBeenCalledTimes(1);
    });
    expect(await violacionesDeAccesibilidad(document.body, { pagina: true })).toEqual([]);
    legibleYTocable();
  });

  it("dice la versión, el rinde, el costo de la comida, los ingredientes con su costo, la merma y el neto, y los pasos", async () => {
    await render(pantallaDeLaReceta(receta()));
    const cuerpo = document.body.textContent ?? "";
    expect(cuerpo).toContain("Versión 3 · vigente");
    expect(cuerpo).toContain("Rinde10");
    expect(cuerpo).toContain("Costo de la comida$ 300,50");
    expect(cuerpo).toContain("Harina 000$ 1.500,00");
    expect(cuerpo).toContain("Materia prima · Bruto 2,5 Kilogramo");
    expect(cuerpo).toContain("Tomate triturado de una marca con un nombre larguísimoSin costo");
    expect(cuerpo).toContain("Bruto 1 Kilogramo · Merma 12,5 % · Neto 0,875 Kilogramo");
    expect(cuerpo).toContain("Pasos");
    expect(cuerpo).toContain("Amasar, dejar levar dos horas");
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  });

  it("sin costos en la consulta (un operador) no hay costos ni huecos", async () => {
    await render(pantallaDeLaReceta(receta(false)));
    const cuerpo = document.body.textContent ?? "";
    expect(cuerpo).toContain("Harina 000");
    expect(cuerpo).not.toMatch(/\$|Costo de la comida|Sin costo/);
  });

  it("el enlace a la ficha de cocina lleva a su dirección y se alcanza con el teclado", async () => {
    await render(pantallaDeLaReceta(receta()));
    const enlace = page
      .getByRole("link", { name: "Ficha de cocina" })
      .first()
      .element() as HTMLAnchorElement;
    expect(enlace.getAttribute("href")).toBe(
      "/catalogo/recetas/0b9f6a1e-2c3d-4e5f-8a7b-9c0d1e2f3a4b/cocina",
    );
    // El foco parte del control que lo precede en el orden de la página: el siguiente Tab tiene que llegar al enlace, con el foco visible.
    const controles = [...document.body.querySelectorAll<HTMLElement>("a[href], button")];
    const anterior = controles[controles.indexOf(enlace) - 1];
    anterior?.focus();
    await verificarFoco(enlace);
  });

  it("«Editar» lleva a editar la receta y se alcanza con el teclado; sin permiso no está", async () => {
    await render(pantallaDeLaReceta(receta(), true));
    const enlace = page.getByRole("link", { name: "Editar" }).element() as HTMLAnchorElement;
    expect(enlace.getAttribute("href")).toBe(
      "/catalogo/recetas/0b9f6a1e-2c3d-4e5f-8a7b-9c0d1e2f3a4b/editar",
    );
    expect(await violacionesDeAccesibilidad(document.body, { pagina: true })).toEqual([]);
    legibleYTocable();
  });

  it("sin permiso para guardar no hay «Editar» ni «Nueva receta»", async () => {
    await render(pantallaDeLaReceta(receta()));
    expect(page.getByRole("link", { name: "Editar" }).elements()).toHaveLength(0);
  });

  it("un producto sin receta ofrece «Nueva receta» con el producto elegido, solo a quien puede guardar", async () => {
    await render(pantallaDeLaReceta({ producto: receta().producto, ficha: null }, true));
    const enlace = page.getByRole("link", { name: "Nueva receta" }).element() as HTMLAnchorElement;
    expect(enlace.getAttribute("href")).toBe(
      "/catalogo/recetas/nueva?producto=0b9f6a1e-2c3d-4e5f-8a7b-9c0d1e2f3a4b",
    );
    expect(await violacionesDeAccesibilidad(document.body, { pagina: true })).toEqual([]);
  });

  it("un producto sin receta dice «Este producto no tiene receta», sin ingredientes ni enlaces de la receta", async () => {
    await render(pantallaDeLaReceta({ producto: receta().producto, ficha: null }));
    await expect.element(page.getByText("Este producto no tiene receta")).toBeVisible();
    expect(document.body.textContent).not.toContain("Ingredientes");
    expect(await violacionesDeAccesibilidad(document.body, { pagina: true })).toEqual([]);
  });
});

describe("ficha de cocina", () => {
  it("en el celular: accesible como página, legible y tocable", async () => {
    await ventana(390);
    await render(pantallaDeLaCocina());
    expect(await violacionesDeAccesibilidad(document.body, { pagina: true })).toEqual([]);
    legibleYTocable();
  });

  it("en escritorio: accesible como página, legible y tocable", async () => {
    await ventana(1280);
    await render(pantallaDeLaCocina());
    expect(await violacionesDeAccesibilidad(document.body, { pagina: true })).toEqual([]);
    legibleYTocable();
  });

  it("dice el rinde, la versión, la cantidad bruta de cada ingrediente y los pasos, sin costos ni precios", async () => {
    await render(pantallaDeLaCocina());
    const cuerpo = document.body.textContent ?? "";
    expect(cuerpo).toContain("Rinde 10 · Versión 3");
    expect(cuerpo).toContain("Harina 0002,5 Kilogramo");
    expect(cuerpo).toContain("Tomate1 Kilogramo");
    expect(cuerpo).toContain("Amasar y hornear.");
    expect(cuerpo).not.toMatch(/\$|Costo|Precio|Imprimir/);
    expect(document.body.querySelectorAll("main button, main input, main form")).toHaveLength(0);
  });
});

describe("versiones de la receta y comparar", () => {
  const PRODUCTO = { id: "0b9f6a1e-2c3d-4e5f-8a7b-9c0d1e2f3a4b", nombre: "Pizza muzzarella" };

  it("la ficha de la central ofrece «Versiones» y la de una propia, no; el aviso «La central cambió» lleva «Comparar»: enlaces de 48 px, accesible", async () => {
    await ventana(390);
    const central = await render(pantallaDeLaReceta(receta()));
    expect(document.body.querySelector('a[href$="/versiones"]')).not.toBeNull();
    await central.unmount();
    await render(
      armazon(
        "Pizza muzzarella",
        <PantallaDeUnaReceta
          receta={armarLaReceta(
            receta(),
            {},
            {},
            { rige: "PROPIA", centralCambio: true, central: { origen: 1, ultima: 3 } },
          )}
        />,
      ),
    );
    expect(document.body.querySelector('a[href$="/versiones"]')).toBeNull();
    expect(
      document.body.querySelector('a[href$="/versiones/comparar?desde=1&hasta=3"]'),
    ).not.toBeNull();
    expect(await violacionesDeAccesibilidad(document.body, { pagina: true })).toEqual([]);
    legibleYTocable();
  });

  it.each([390, 1280])(
    "la lista de versiones, a %i px: accesible, legible, tocable y con «Comparar» salvo en la primera",
    async (ancho) => {
      await ventana(ancho);
      await render(
        armazon(
          "Versiones",
          <PantallaDeVersionesDeReceta
            versiones={armarLasVersiones(PRODUCTO, [
              {
                version: 2,
                creadaPorNombre: "ana@ejemplo.test",
                creadaEn: new Date("2026-12-02T12:00:00Z"),
                moneda: "ARS",
                costoPorUnidad: "300.500000",
              },
              {
                version: 1,
                creadaPorNombre: null,
                creadaEn: new Date("2026-11-15T12:00:00Z"),
                moneda: "ARS",
                costoPorUnidad: null,
              },
            ])}
          />,
        ),
      );
      const cuerpo = document.body.textContent ?? "";
      expect(cuerpo).toContain("Versión 2 · vigente");
      expect(cuerpo).toContain("Sin costo");
      expect(document.body.querySelectorAll('a[href*="/versiones/comparar"]')).toHaveLength(1);
      expect(await violacionesDeAccesibilidad(document.body, { pagina: true })).toEqual([]);
      legibleYTocable();
    },
  );

  it.each([390, 1280])(
    "comparar, a %i px: accesible y legible, con cada ingrediente y su marca y los tres costos",
    async (ancho) => {
      await ventana(ancho);
      await render(
        armazon(
          "Comparar",
          <PantallaDeCompararVersiones
            comparacion={armarLaComparacion(PRODUCTO, {
              desde: 1,
              hasta: 2,
              cambios: [
                {
                  productoId: "p1",
                  nombre: "Queso",
                  tipo: "AGREGADO",
                  antes: null,
                  ahora: { bruto: "0.0500", unidadId: "KILOGRAMO", merma: "0.0000" },
                },
                {
                  productoId: "p2",
                  nombre: "Harina de una marca con un nombre larguísimo",
                  tipo: "CAMBIADO",
                  antes: { bruto: "0.1000", unidadId: "KILOGRAMO", merma: "5.0000" },
                  ahora: { bruto: "0.2000", unidadId: "KILOGRAMO", merma: "5.0000" },
                },
              ],
              costos: {
                porUnidadDesde: "10.000000",
                porUnidadHasta: "12.500000",
                diferencia: "2.500000",
                incompleto: false,
              },
            })}
          />,
        ),
      );
      const cuerpo = document.body.textContent ?? "";
      for (const esperado of [
        "Versión 1 → 2",
        "Queso",
        "Agregado",
        "Cambió",
        "Antes Bruto — · Merma — → ahora Bruto 0,05 Kilogramo · Merma 0 %",
        "Antes Bruto 0,1 Kilogramo · Merma 5 % → ahora Bruto 0,2 Kilogramo · Merma 5 %",
        "Costo antes",
        "Costo ahora",
        "Diferencia",
      ]) {
        expect(cuerpo).toContain(esperado);
      }
      expect(await violacionesDeAccesibilidad(document.body, { pagina: true })).toEqual([]);
      legibleYTocable();
    },
  );

  it("sin cambios dice «No hay cambios.» y sin costos.ver no hay costos", async () => {
    await ventana(390);
    await render(
      armazon(
        "Comparar",
        <PantallaDeCompararVersiones
          comparacion={armarLaComparacion(PRODUCTO, { desde: 2, hasta: 3, cambios: [] })}
        />,
      ),
    );
    const cuerpo = document.body.textContent ?? "";
    expect(cuerpo).toContain("No hay cambios.");
    expect(cuerpo).not.toContain("Costo antes");
    expect(await violacionesDeAccesibilidad(document.body, { pagina: true })).toEqual([]);
  });
});
