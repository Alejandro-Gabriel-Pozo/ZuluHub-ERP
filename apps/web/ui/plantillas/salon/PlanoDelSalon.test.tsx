import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { legibleYTocable } from "../../pruebas/ayudas-de-emision";
import { MEDIDAS_DE_PRUEBA } from "../../pruebas/ayudas-de-mesas";
import { violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { PlanoDelSalon } from "./PlanoDelSalon.cliente";
import { olvidarLaOrientacionDeEstaVisita } from "./orientacion-guardada";
import { armarElMapa, type MesaDelMapaDeLaPantalla } from "./modelo-del-mapa";

/**
 * El plano del salón en Chromium (etapa 1 del plano vivo): las mesas en su lugar con su estado dicho con el trazo y con texto (nunca solo color), el control «Orientación» con sus cuatro lados (el elegido
 * marcado), el giro que mueve las mesas y no los números, la orientación recordada en el dispositivo, y que la pantalla ande igual sin almacenamiento o con un valor guardado adulterado; axe en 390 y 1280 px.
 */
const MESAS: readonly MesaDelMapaDeLaPantalla[] = [
  {
    mesaId: "m1",
    numero: 1,
    estado: "LIBRE",
    forma: "CUADRADA",
    tamano: "CHICA",
    columna: 1,
    fila: 1,
  },
  {
    mesaId: "m2",
    numero: 2,
    estado: "EN_PEDIDO",
    forma: "CUADRADA",
    tamano: "CHICA",
    columna: 4,
    fila: 1,
  },
  {
    mesaId: "m3",
    numero: 3,
    estado: "OCUPADA",
    forma: "LARGA",
    tamano: "CHICA",
    columna: 1,
    fila: 7,
  },
  {
    mesaId: "m4",
    numero: 4,
    estado: "UNIDA",
    unidaAMesa: 3,
    forma: "CUADRADA",
    tamano: "CHICA",
    columna: 13,
    fila: 8,
  },
];
const REDONDA_EN_PEDIDO: MesaDelMapaDeLaPantalla = {
  mesaId: "m5",
  numero: 5,
  estado: "EN_PEDIDO",
  forma: "REDONDA",
  tamano: "CHICA",
  columna: 8,
  fila: 4,
};
const vivo = () => {
  const plano = armarElMapa({}, [...MESAS, REDONDA_EN_PEDIDO], null, MEDIDAS_DE_PRUEBA).plano;
  if (plano === null) throw new Error("plano");
  return plano;
};
const izquierdaDe = (numero: number): string =>
  (
    document.querySelector(`a[href$="m${String(numero)}"]`)?.closest("li") as HTMLElement
  ).style.getPropertyValue("--izquierda");

beforeEach(() => {
  olvidarLaOrientacionDeEstaVisita();
  localStorage.clear();
});
afterEach(async () => {
  vi.restoreAllMocks();
  localStorage.clear();
  await page.viewport(390, 844);
});

describe("PlanoDelSalon", () => {
  it("dice el estado de cada mesa con texto y con el trazo, tiene el control con los cuatro lados y pasa axe en 390 y 1280 px", async () => {
    for (const [ancho, alto] of [
      [390, 900],
      [1280, 800],
    ] as const) {
      await page.viewport(ancho, alto);
      const { unmount } = await render(<PlanoDelSalon vivo={vivo()} />);
      await expect
        .element(page.getByRole("list", { name: "Plano", includeHidden: true }))
        .toBeVisible();
      await expect.element(page.getByText("Mesa 1, Libre")).toBeInTheDocument();
      await expect.element(page.getByText("Mesa 2, En pedido")).toBeInTheDocument();
      await expect.element(page.getByText("Mesa 3, Ocupada")).toBeInTheDocument();
      await expect.element(page.getByText("Mesa 4, Unida a la mesa 3")).toBeInTheDocument();
      const trazo = (estado: string) =>
        getComputedStyle(document.querySelector(`[data-estado="${estado}"] > *`) as Element)
          .borderTopStyle;
      expect(trazo("EN_PEDIDO")).toBe("dashed");
      expect(trazo("UNIDA")).toBe("dotted");
      expect(trazo("LIBRE")).toBe("solid");
      // La mesa redonda se dibuja con una elipse: su trazo también distingue el estado.
      expect(
        getComputedStyle(
          document.querySelector('[data-forma="REDONDA"][data-estado="EN_PEDIDO"] svg') as Element,
        ).strokeDasharray,
      ).not.toBe("none");
      expect(
        getComputedStyle(document.querySelector('[data-estado="OCUPADA"] > *') as Element)
          .borderTopWidth,
      ).toBe("4px");
      // El plano es solo visual: oculto para el lector de pantalla y sus enlaces fuera del orden del teclado (las tarjetas de la pantalla del salón ofrecen los enlaces).
      expect(document.querySelectorAll('[aria-hidden="true"] a[tabindex="-1"]')).toHaveLength(5);
      expect(page.getByRole("link").elements()).toHaveLength(0);
      await expect.element(page.getByRole("group", { name: "Orientación" })).toBeVisible();
      for (const lado of [
        "Desde abajo",
        "Desde la izquierda",
        "Desde arriba",
        "Desde la derecha",
      ]) {
        await expect.element(page.getByRole("button", { name: lado })).toBeVisible();
      }
      await expect
        .element(page.getByRole("button", { name: "Desde abajo" }))
        .toHaveAttribute("aria-pressed", "true");
      expect(await violacionesDeAccesibilidad()).toEqual([]);
      legibleYTocable();
      await unmount();
    }
  });

  it("elegir un lado mueve las mesas, marca el botón, no gira los números y se recuerda al volver", async () => {
    const { unmount } = await render(<PlanoDelSalon vivo={vivo()} />);
    const antes = izquierdaDe(1);
    await userEvent.click(page.getByRole("button", { name: "Desde la izquierda" }));
    await expect
      .element(page.getByRole("button", { name: "Desde la izquierda" }))
      .toHaveAttribute("aria-pressed", "true");
    await expect
      .element(page.getByRole("button", { name: "Desde abajo" }))
      .toHaveAttribute("aria-pressed", "false");
    expect(izquierdaDe(1)).not.toBe(antes);
    // La cuadrícula pasó a 9 columnas × 14 filas y los enlaces siguen siendo cinco.
    expect((document.querySelector("ul") as HTMLElement).style.getPropertyValue("--columnas")).toBe(
      "9",
    );
    expect(document.querySelectorAll("a")).toHaveLength(5);
    expect(getComputedStyle(document.querySelector("a span:last-child") as Element).transform).toBe(
      "none",
    );
    expect(localStorage.getItem("pd:salon:orientacion")).toBe("90");
    await unmount();

    // Otra vez en la pantalla (otra visita): vuelve a la orientación elegida.
    await render(<PlanoDelSalon vivo={vivo()} />);
    await expect
      .element(page.getByRole("button", { name: "Desde la izquierda" }))
      .toHaveAttribute("aria-pressed", "true");
  });

  it("las cuatro orientaciones, una tras otra, y volver a «Desde abajo» deja el plano como estaba", async () => {
    await render(<PlanoDelSalon vivo={vivo()} />);
    const antes = [1, 2, 3, 4, 5].map(izquierdaDe);
    for (const lado of ["Desde la izquierda", "Desde arriba", "Desde la derecha", "Desde abajo"]) {
      await userEvent.click(page.getByRole("button", { name: lado }));
      await expect
        .element(page.getByRole("button", { name: lado }))
        .toHaveAttribute("aria-pressed", "true");
      expect(document.querySelectorAll("a")).toHaveLength(5);
    }
    expect([1, 2, 3, 4, 5].map(izquierdaDe)).toEqual(antes);
  });

  it("sin almacenamiento en el dispositivo la pantalla anda igual: el plano gira y no se rompe", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("sin almacenamiento");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("sin almacenamiento");
    });
    await render(<PlanoDelSalon vivo={vivo()} />);
    await expect
      .element(page.getByRole("button", { name: "Desde abajo" }))
      .toHaveAttribute("aria-pressed", "true");
    await userEvent.click(page.getByRole("button", { name: "Desde arriba" }));
    await expect
      .element(page.getByRole("button", { name: "Desde arriba" }))
      .toHaveAttribute("aria-pressed", "true");
    expect(document.querySelectorAll("a")).toHaveLength(5);
  });

  it("un valor guardado que no es una de las cuatro orientaciones se ignora", async () => {
    for (const adulterado of ["999", "abc", "", "-90", "90.5"]) {
      localStorage.setItem("pd:salon:orientacion", adulterado);
      const { unmount } = await render(<PlanoDelSalon vivo={vivo()} />);
      await expect
        .element(page.getByRole("button", { name: "Desde abajo" }))
        .toHaveAttribute("aria-pressed", "true");
      await unmount();
    }
  });

  describe("con figuras del salón", () => {
    const FIGURAS = [
      { id: "f1", tipo: "BARRA", columna: 5, fila: 1, ancho: 5, alto: 2 },
      { id: "f2", tipo: "PUERTA", columna: 14, fila: 9, ancho: 1, alto: 1 },
      { id: "f3", tipo: "INVENTADA", columna: 1, fila: 1, ancho: 1, alto: 1 },
      { id: "f4", tipo: "PARED", columna: 14, fila: 1, ancho: 3, alto: 1 },
    ];
    const conFiguras = () => {
      const plano = armarElMapa({}, MESAS, null, MEDIDAS_DE_PRUEBA, FIGURAS).plano;
      if (plano === null) throw new Error("plano");
      return plano;
    };
    const dibujo = () => document.querySelector("li[aria-hidden='true'] > svg") as SVGSVGElement;

    it("dibuja solo las figuras de un tipo conocido y dentro del salón, detrás de las mesas, sin sumar enlaces ni texto para el lector, y pasa axe", async () => {
      await page.viewport(390, 900);
      await render(<PlanoDelSalon vivo={conFiguras()} />);
      // La barra y la puerta se dibujan; la de tipo desconocido y la pared que se sale de la cuadrícula, no.
      expect(dibujo().querySelectorAll(":scope > g > g")).toHaveLength(2);
      expect(page.getByRole("link").elements()).toHaveLength(0);
      expect(dibujo().textContent).toBe("");
      expect(await violacionesDeAccesibilidad()).toEqual([]);
    });

    it("las figuras giran con el plano: al mirar desde otro lado el dibujo cambia de proporción y vuelve al volver", async () => {
      await render(<PlanoDelSalon vivo={conFiguras()} />);
      const [vw0, vh0] = (dibujo().getAttribute("viewBox") ?? "").split(" ").slice(2).map(Number);
      await userEvent.click(page.getByRole("button", { name: "Desde la izquierda" }));
      const [vw1, vh1] = (dibujo().getAttribute("viewBox") ?? "").split(" ").slice(2).map(Number);
      expect([vw1, vh1]).toEqual([vh0, vw0]);
      expect(dibujo().querySelector(":scope > g")?.getAttribute("transform")).toContain(
        "rotate(90)",
      );
      await userEvent.click(page.getByRole("button", { name: "Desde abajo" }));
      expect(dibujo().getAttribute("viewBox")).toBe(`0 0 ${String(vw0)} ${String(vh0)}`);
    });

    it("sin figuras el plano es el de siempre: no hay capa de dibujo", async () => {
      await render(<PlanoDelSalon vivo={vivo()} />);
      expect(document.querySelector("li[aria-hidden='true'] > svg")).toBeNull();
    });
  });
});

describe("PlanoDelSalon: las mesas primero", () => {
  it("la orientación va después del plano, en la pantalla y en el orden del teclado", async () => {
    await render(<PlanoDelSalon vivo={vivo()} />);
    const plano = document.querySelector("ul") as HTMLElement;
    const grupo = page.getByRole("group", { name: "Orientación" }).element();
    expect(plano.compareDocumentPosition(grupo) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(grupo.getBoundingClientRect().top).toBeGreaterThan(plano.getBoundingClientRect().bottom);
  });

  it("la mesa redonda no tiene cuadrado detrás en ningún estado, y el borde toma el color del estado", async () => {
    await render(<PlanoDelSalon vivo={vivo()} />);
    const redondas = document.querySelectorAll('[data-forma="REDONDA"] > *');
    expect(redondas.length).toBeGreaterThan(0);
    for (const contenido of redondas) {
      const estilo = getComputedStyle(contenido);
      expect(estilo.backgroundColor).toBe("rgba(0, 0, 0, 0)");
      expect(estilo.borderTopStyle).toBe("none");
    }
    const color = (estado: string) => {
      const mesa = document.querySelector(`[data-estado="${estado}"]`) as Element;
      const elipse = mesa.querySelector("svg");
      return elipse === null
        ? getComputedStyle(mesa.firstElementChild as Element).borderTopColor
        : getComputedStyle(elipse).stroke;
    };
    expect(new Set([color("LIBRE"), color("EN_PEDIDO"), color("OCUPADA")]).size).toBe(3);
  });
});

describe.each([390, 1280])("PlanoDelSalon: botones de orientación (%i px)", (ancho) => {
  it("son livianos (borde fino, peso normal) y conservan 48 px de alto", async () => {
    await page.viewport(ancho, 900);
    await render(<PlanoDelSalon vivo={vivo()} />);
    for (const name of ["Desde abajo", "Desde la izquierda"]) {
      const boton = page.getByRole("button", { name }).element();
      const estilo = getComputedStyle(boton);
      expect(estilo.borderTopWidth).toBe("1px");
      expect(Number(estilo.fontWeight)).toBeLessThan(600);
      expect(boton.getBoundingClientRect().height).toBeGreaterThanOrEqual(48);
    }
  });
});
