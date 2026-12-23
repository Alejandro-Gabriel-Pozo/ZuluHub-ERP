import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import type {
  VistaDeProducto,
  VistaDeSeccion,
  VistaDeVidriera,
} from "../../../../../src/capacidades/experiencia/vidriera/vista";
import { contraste } from "../../pruebas/contraste";
import { violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { PlantillaDeVidriera } from "./PlantillaDeVidriera.cliente";
import {
  REDES_DE_PRUEBA,
  TEXTOS,
  fotoDePrueba,
  productoDePrueba,
  vidrieraDePrueba,
} from "./datosDePrueba";

const URL_INICIAL = window.location.href;
const PORTAL = { href: "/portal/hotel", texto: "← PORTAL" };

afterEach(async () => {
  vi.restoreAllMocks();
  window.history.replaceState(null, "", URL_INICIAL);
  Reflect.deleteProperty(navigator, "connection");
  await page.viewport(390, 844);
});

/** Un navegador «normal»: sin nada especial. Los casos que antes forzaban Lista (ahorro de datos, red lenta, movimiento reducido, tardanza) se prueban abajo con sus propias señales. */
function entorno(
  opciones: { ms?: number; saveData?: boolean; tipo?: string; reducido?: boolean } = {},
) {
  const { ms = 400, saveData = false, tipo = "4g", reducido = false } = opciones;
  vi.spyOn(performance, "now").mockReturnValue(ms);
  Object.defineProperty(navigator, "connection", {
    configurable: true,
    value: { saveData, effectiveType: tipo },
  });
  const original = window.matchMedia.bind(window);
  vi.spyOn(window, "matchMedia").mockImplementation((consulta: string) =>
    consulta.includes("prefers-reduced-motion")
      ? { ...original("(min-width: 0px)"), matches: reducido, media: consulta }
      : original(consulta),
  );
}

const libro = (resto: Parameters<typeof vidrieraDePrueba>[0] = {}): VistaDeVidriera =>
  vidrieraDePrueba({ modelo: "LIBRO", cantidad: 12, ...resto });

async function abrir(
  vista: VistaDeVidriera = libro(),
  alPortal: { href: string; texto: string } | null = null,
) {
  await render(<PlantillaDeVidriera vista={vista} textos={TEXTOS} alPortal={alPortal} />);
}

/** Una carta con `n` secciones de 3 productos cada una (el índice largo) o una con una sección de `productos` ítems (la hoja larga). */
function conSecciones(n: number, productos = 3): VistaDeVidriera {
  const base = libro();
  const secciones: VistaDeSeccion[] = Array.from({ length: n }, (_, i) => ({
    id: `seccion-${i + 1}`,
    nombre: `Sección de prueba número ${i + 1}`,
    productos: Array.from({ length: productos }, (_, j) => ({
      ...productoDePrueba(`Plato ${i + 1}-${j + 1}`, 1000 + i * 100 + j, {
        descripcion: "Una descripción que ocupa un renglón o dos según el ancho.",
      }),
      seccion: `seccion-${i + 1}`,
    })),
  }));
  return { ...base, secciones, totalDeProductos: n * productos };
}

const raiz = () => document.querySelector("[data-pagina-actual]") as HTMLElement;
const paginaActual = () => raiz().dataset["paginaActual"];
const contador = () => document.querySelector('[role="status"]')?.textContent ?? "";
const hojaActiva = () =>
  document.querySelector(
    '[data-pagina]:not([inert])[data-pagina]:not([data-pagina="portada"])',
  ) as HTMLElement;
const enRaiz = <T extends Element>(selector: string) => raiz().querySelector<T>(selector);
const barra = () => enRaiz<HTMLElement>('[class*="barra"]') as HTMLElement;
const riel = () => enRaiz<HTMLElement>('[class*="riel"]') as HTMLElement;
const degrade = () => enRaiz<HTMLElement>('[class*="degrade"]') as HTMLElement;

async function irAlIndice() {
  await userEvent.click(page.getByRole("button", { name: "Siguiente" }));
  await vi.waitFor(() => {
    expect(paginaActual()).toBe("indice");
  });
}

async function irALaSeccion(i: number) {
  await irAlIndice();
  await userEvent.click(
    page.getByRole("link", { name: new RegExp(`^${String(i).padStart(2, "0")} `) }),
  );
  await vi.waitFor(() => {
    expect(paginaActual()).toBe("seccion");
  });
}

describe("PlantillaLibro: cuándo se monta", () => {
  it("con el modelo Lista no monta el Libro", async () => {
    entorno();
    await abrir(vidrieraDePrueba({ modelo: "LISTA", cantidad: 12 }));
    expect(page.getByRole("button", { name: "Anterior" }).elements()).toHaveLength(0);
  });

  it("con modelo Libro y buen entorno monta el Libro", async () => {
    entorno();
    await abrir();
    expect(paginaActual()).toBe("portada");
    await expect.element(page.getByRole("button", { name: "Anterior" })).toBeDisabled();
  });

  it.each([
    ["el HTML y el script tardaron 4,8 s", { ms: 4800 }],
    ["hay ahorro de datos", { saveData: true }],
    ["la red es 2g", { tipo: "2g" }],
    ["la red es slow-2g", { tipo: "slow-2g" }],
    ["se pidió movimiento reducido", { reducido: true }],
  ])(
    "cuando %s igual monta el Libro (sin reserva automática, DEC-CAT-027)",
    async (_m, opciones) => {
      entorno(opciones);
      await abrir();
      expect(paginaActual()).toBe("portada");
      await expect.element(page.getByRole("button", { name: "Anterior" })).toBeDisabled();
    },
  );
});

describe("PlantillaLibro: sin controles manuales (dueño, 01/12/2026)", () => {
  it("ni el Libro ni la Lista ofrecen «Letra» ni «Ver como lista» / «Ver como libro»", async () => {
    entorno();
    await abrir();
    for (const nombre of [/^Letra/, /Ver como/, /Tamaño de la letra/]) {
      expect(page.getByRole("button", { name: nombre }).elements()).toHaveLength(0);
      expect(page.getByRole("group", { name: nombre }).elements()).toHaveLength(0);
    }
    expect(document.body.textContent).not.toMatch(/Ver como|Letra normal|Letra grande/);
  });

  it("recorrer el Libro no guarda nada en el navegador", async () => {
    entorno();
    await abrir();
    await irAlIndice();
    await userEvent.keyboard("{ArrowRight}");
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
    expect(document.cookie).toBe("");
  });
});

describe("PlantillaLibro: portada", () => {
  it.each([390, 360])(
    "a %i px la invitación y un rubro largo entran en un solo renglón",
    async (ancho) => {
      entorno();
      await page.viewport(ancho, 844);
      await abrir(libro({ rubro: "Restaurante y parrilla" }));
      for (const texto of ["Deslizá para ver el menú", "Restaurante y parrilla"]) {
        const elemento = page.getByText(texto).element();
        const renglon = Number.parseFloat(getComputedStyle(elemento).lineHeight);
        expect(elemento.getBoundingClientRect().height, texto).toBeLessThan(renglon * 1.5);
      }
    },
  );

  it("muestra la imagen a pantalla completa, el logo sin recuadro, rubro, nombre, lugar y la invitación", async () => {
    entorno();
    const portada = fotoDePrueba(120, 800, 1200).direccion;
    const logo = fotoDePrueba(60, 64, 64).direccion;
    await abrir(libro({ portada, logo }));
    const imagen = enRaiz<HTMLImageElement>("img[data-portada]");
    expect(imagen?.getAttribute("src")).toBe(portada);
    expect(imagen?.getAttribute("alt")).toBe("");
    const pagina = enRaiz<HTMLElement>('[data-pagina="portada"]') as HTMLElement;
    const caja = imagen?.getBoundingClientRect() as DOMRect;
    expect(caja.width).toBeCloseTo(pagina.getBoundingClientRect().width, 0);
    expect(caja.height).toBeCloseTo(pagina.getBoundingClientRect().height, 0);
    expect(enRaiz("img[data-logo]")?.getAttribute("src")).toBe(logo);
    await expect
      .element(page.getByRole("heading", { level: 1 }))
      .toHaveTextContent("La Esquina Café");
    await expect.element(page.getByText("Cafetería")).toBeVisible();
    await expect.element(page.getByText(/^Av\. Belgrano 412/)).toBeVisible();
    await expect.element(page.getByText("Deslizá para ver el menú")).toBeVisible();
  });

  it("el logo no lleva placa ni recuadro: sin borde, sin fondo y sin sombra propios", async () => {
    entorno();
    await abrir(libro({ logo: fotoDePrueba(60, 64, 64).direccion }));
    const marco = enRaiz<HTMLElement>("img[data-logo]")?.parentElement as HTMLElement;
    for (const el of [marco, enRaiz("img[data-logo]") as HTMLElement]) {
      const estilo = getComputedStyle(el);
      expect(estilo.borderTopWidth).toBe("0px");
      expect(estilo.backgroundColor).toBe("rgba(0, 0, 0, 0)");
      expect(estilo.boxShadow).toBe("none");
    }
  });

  it("detrás del logo hay un halo oscuro (la mancha de fondo del marco del logo)", async () => {
    entorno();
    await abrir(libro({ logo: fotoDePrueba(60, 64, 64).direccion }));
    const marco = enRaiz<HTMLElement>("img[data-logo]")?.parentElement as HTMLElement;
    const halo = getComputedStyle(marco, "::before");
    expect(halo.backgroundImage).toContain("radial-gradient");
    expect(parseFloat(halo.width)).toBeGreaterThanOrEqual(200);
  });

  it("un logo que no llega se quita y queda la inicial, sin imagen rota", async () => {
    entorno();
    await abrir(libro({ logo: "/no-existe-logo.webp" }));
    await vi.waitFor(() => {
      expect(enRaiz("img[data-logo]")).toBeNull();
    });
    expect(enRaiz("[data-logo-inicial]")?.textContent).toBe("L");
  });

  it("sin imagen de portada no hay <img> de fondo y la portada se lee igual", async () => {
    entorno();
    await abrir(libro({ portada: null }));
    expect(enRaiz("img[data-portada]")).toBeNull();
    await expect.element(page.getByText("Deslizá para ver el menú")).toBeVisible();
  });

  it("el mensaje de portada de la carta reemplaza a la invitación de siempre", async () => {
    entorno();
    await abrir({ ...libro(), mensajeDePortada: "Bienvenidos al Parador" });
    await expect.element(page.getByText("Bienvenidos al Parador")).toBeVisible();
    expect(page.getByText("Deslizá para ver el menú").elements()).toHaveLength(0);
  });

  it("sin rubro ni lugar no hay esas líneas", async () => {
    entorno();
    await abrir(libro({ rubro: null, lugar: null }));
    expect(page.getByText("Cafetería").elements()).toHaveLength(0);
    expect(page.getByText(/Belgrano/).elements()).toHaveLength(0);
  });
});

describe("PlantillaLibro: letra (DEC-CAT-076)", () => {
  it.each([390, 1280])(
    "a %i px todo lo que se lee mide 16 px o más, con nombres largos y sin correrse de costado",
    async (ancho) => {
      entorno();
      await page.viewport(ancho, ancho === 390 ? 844 : 900);
      const largo = "Plato con un nombre larguísimo de la casa de la esquina del puerto";
      const vista = conSecciones(6);
      await abrir(
        {
          ...vista,
          nombre: "Parador Restaurante La Esquina del Puerto Viejo",
          secciones: vista.secciones.map((s) => ({
            ...s,
            nombre: `${s.nombre} con un título bien largo`,
            productos: s.productos.map((p) => ({ ...p, nombre: `${largo} ${p.nombre}` })),
          })),
        },
        PORTAL,
      );
      const revisar = () => {
        const chicos = [...raiz().querySelectorAll<HTMLElement>("*")]
          .filter((el) => !el.closest('[class*="separador"]'))
          .filter((el) =>
            [...el.childNodes].some((n) => n.nodeType === 3 && (n.textContent ?? "").trim() !== ""),
          )
          .filter((el) => Number.parseFloat(getComputedStyle(el).fontSize) < 16)
          .map((el) => `${el.className}: ${el.textContent}`);
        expect(chicos).toEqual([]);
        expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(ancho);
        for (const hoja of [raiz(), barra()])
          expect(hoja.scrollWidth).toBeLessThanOrEqual(hoja.clientWidth);
      };
      revisar();
      await irALaSeccion(2);
      revisar();
    },
  );
});

describe("PlantillaLibro: «← PORTAL»", () => {
  it("es una barra fija con su línea inferior en la portada, el índice y las secciones", async () => {
    entorno();
    await abrir(libro(), PORTAL);
    const enlace = () => page.getByRole("link", { name: "← PORTAL" });
    await expect.element(enlace()).toBeVisible();
    expect(enlace().element().getAttribute("href")).toBe("/portal/hotel");
    expect(getComputedStyle(enlace().element()).borderBottomWidth).toBe("1px");
    await irAlIndice();
    await expect.element(enlace()).toBeVisible();
    await userEvent.click(page.getByRole("link", { name: /^01 / }));
    await vi.waitFor(() => {
      expect(paginaActual()).toBe("seccion");
    });
    await expect.element(enlace()).toBeVisible();
    // Fija: no se mueve cuando la hoja baja.
    const antes = enlace().element().getBoundingClientRect().top;
    hojaActiva().scrollTop = 999;
    expect(enlace().element().getBoundingClientRect().top).toBe(antes);
  });

  it("sin portal que se sirva no hay barra", async () => {
    entorno();
    await abrir(libro(), null);
    expect(page.getByRole("link", { name: "← PORTAL" }).elements()).toHaveLength(0);
  });
});

describe("PlantillaLibro: índice, secciones y barra de abajo", () => {
  it("el índice numera 01, 02… a la izquierda del título; en la barra va «n / total» en vez del botón ÍNDICE", async () => {
    entorno();
    await abrir();
    await expect.element(page.getByRole("button", { name: "Índice" })).toBeVisible();
    expect(contador()).toBe("");
    await irAlIndice();
    expect(contador()).toBe("2 / 8");
    expect(page.getByRole("button", { name: "Índice" }).elements()).toHaveLength(0);
    const filas = [...document.querySelectorAll("[data-pagina='indice'] ol li a")];
    expect(filas.map((a) => a.children[0]?.textContent)).toEqual([
      "01",
      "02",
      "03",
      "04",
      "05",
      "06",
    ]);
    expect(filas.map((a) => a.children[1]?.textContent)).toEqual(
      libro().secciones.map((s) => s.nombre),
    );
    // Mismo renglón: el número queda a la izquierda y a la altura del primer renglón del título (que puede ocupar dos).
    for (const a of filas) {
      const [n, t] = [a.children[0], a.children[1]].map((e) => e?.getBoundingClientRect()) as [
        DOMRect,
        DOMRect,
      ];
      expect(n.top).toBeGreaterThanOrEqual(t.top - 2);
      expect(n.bottom).toBeLessThanOrEqual(t.top + 34);
      expect(n.right).toBeLessThanOrEqual(t.left);
    }
    // El índice ya no muestra la cantidad de productos.
    expect(document.querySelector("[data-pagina='indice']")?.textContent).not.toMatch(/\d+\s*$/m);
  });

  it("la sección muestra «n / m» arriba (con «Sección n de m» para lectores de pantalla), título, ítems y la nota de IVA", async () => {
    entorno();
    await abrir();
    await irALaSeccion(2);
    const hoja = hojaActiva();
    const numero = hoja.querySelector('[class*="numeroDeSeccion"]') as HTMLElement;
    expect(numero.textContent).toBe("2 / 6");
    expect(numero.getAttribute("aria-label")).toBe("Sección 2 de 6");
    await vi.waitFor(() => {
      expect(document.activeElement?.id).toBe("infusiones");
    });
    expect(hoja.querySelector("h2")?.textContent).toBe("Infusiones");
    expect(hoja.querySelectorAll("li").length).toBeGreaterThan(0);
    expect(hoja.textContent).toContain("Los precios incluyen IVA.");
    // Los precios siguen con el formato de siempre.
    expect(hoja.textContent).toMatch(/\$ \d{1,3}(\.\d{3})*/);
  });

  it("los ítems llevan nombre, descripción y precio a la derecha, y «Agotado» y guarnición cuando corresponden", async () => {
    entorno();
    await abrir(libro({ cantidad: 12 }));
    await irALaSeccion(1);
    const capuchino = page.getByRole("link", { name: "Capuchino" });
    await expect.element(capuchino).toBeVisible();
    await expect
      .element(capuchino)
      .toHaveAccessibleDescription(/desde \$ 3\.300.*Espresso, leche espumada y cacao amargo\./);
    const li = capuchino.element().closest("li") as HTMLElement;
    const precio = li.querySelector('[class*="precio"]') as HTMLElement;
    expect(precio.textContent).toBe("desde $ 3.300");
    expect(precio.getBoundingClientRect().left).toBeGreaterThan(
      capuchino.element().getBoundingClientRect().right - 1,
    );
    expect(getComputedStyle(capuchino.element()).fontFamily).toMatch(/Georgia|serif/);
    expect(parseInt(getComputedStyle(capuchino.element()).fontWeight, 10)).toBeGreaterThanOrEqual(
      600,
    );
  });

  it("tocar un ítem abre su tarjeta y «Atrás» la cierra; con Ctrl sigue siendo un enlace", async () => {
    entorno();
    await abrir(libro({ cantidad: 12 }));
    await irALaSeccion(1);
    await userEvent.click(page.getByRole("link", { name: "Capuchino" }));
    await expect.element(page.getByRole("dialog")).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await vi.waitFor(() => {
      expect(document.querySelector("dialog[open]")).toBeNull();
    });
    const enlace = page.getByRole("link", { name: "Capuchino" }).element();
    // Se mira DESPUÉS de que React atendió el toque (el documento está más arriba) y se cancela la navegación para no sacar a la prueba de la página.
    let sePrevinoAntes: boolean | null = null;
    document.addEventListener(
      "click",
      (e) => {
        sePrevinoAntes = e.defaultPrevented;
        e.preventDefault();
      },
      { once: true },
    );
    enlace.dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true, ctrlKey: true }),
    );
    expect(sePrevinoAntes).toBe(false);
    expect(document.querySelector("dialog[open]")).toBeNull();
  });

  it("Siguiente, Anterior, ÍNDICE y las flechas del teclado pasan de página", async () => {
    entorno();
    await abrir();
    await irAlIndice();
    await userEvent.keyboard("{ArrowRight}");
    await vi.waitFor(() => {
      expect(paginaActual()).toBe("seccion");
    });
    await userEvent.keyboard("{ArrowRight}");
    await userEvent.keyboard("{ArrowLeft}");
    await userEvent.click(page.getByRole("button", { name: "Anterior" }));
    await vi.waitFor(() => {
      expect(paginaActual()).toBe("indice");
    });
    await userEvent.click(page.getByRole("button", { name: "Siguiente" }));
    await userEvent.click(page.getByRole("button", { name: "Índice" }));
    await vi.waitFor(() => {
      expect(paginaActual()).toBe("indice");
    });
  });

  it("en la última sección «Siguiente» queda sin uso", async () => {
    entorno();
    await abrir();
    await irAlIndice();
    for (let i = 0; i < 6; i += 1) await userEvent.keyboard("{ArrowRight}");
    await expect.element(page.getByRole("button", { name: "Siguiente" })).toBeDisabled();
  });

  it("`#slug` abre esa sección y deja el foco en su título; uno inexistente deja la portada", async () => {
    entorno();
    window.history.replaceState(null, "", "#salados");
    await abrir();
    await vi.waitFor(() => {
      expect(document.activeElement?.id).toBe("salados");
    });
    expect(paginaActual()).toBe("seccion");
  });

  it("un `#slug` que no existe deja la portada", async () => {
    entorno();
    window.history.replaceState(null, "", "#no-existe");
    await abrir();
    expect(paginaActual()).toBe("portada");
  });

  it("si el deslizamiento por mando propio termina en otra página que la pedida, la página activa pasa a ser la que se ve (una página visible e inerte no recibe toques)", async () => {
    entorno();
    await abrir();
    const pista = raiz().querySelector("[data-pagina]")?.parentElement as HTMLElement;
    await userEvent.click(page.getByRole("button", { name: "Siguiente" }));
    // El navegador frena el deslizamiento y la pista vuelve a la portada, sin otro aviso que el ignorado durante el rumbo.
    pista.scrollTo({ left: 0, behavior: "instant" });
    await vi.waitFor(
      () => {
        expect(paginaActual()).toBe("portada");
        expect(
          [...raiz().querySelectorAll("[data-pagina]")].map((p) => p.hasAttribute("inert")),
        ).toEqual([false, true, true, true, true, true, true, true]);
      },
      { timeout: 3000 },
    );
  });

  it("las páginas que no se ven son inertes (no se enfocan ni se tocan)", async () => {
    entorno();
    await abrir();
    const paginas = [...raiz().querySelectorAll("[data-pagina]")];
    expect(paginas.map((p) => p.hasAttribute("inert"))).toEqual([
      false,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
    ]);
  });
});

describe("PlantillaLibro: redes", () => {
  it("con las cuatro cargadas: una fila centrada de íconos con su nombre, que abren afuera sin pasar el origen", async () => {
    entorno();
    await abrir(libro({ redes: REDES_DE_PRUEBA }));
    const enlaces = [...raiz().querySelectorAll<HTMLAnchorElement>('[class*="redes"] a')];
    expect(enlaces.map((a) => a.getAttribute("aria-label"))).toEqual([
      "Instagram",
      "WhatsApp",
      "Ubicación",
      "Facebook",
    ]);
    expect(enlaces.map((a) => a.getAttribute("href"))).toEqual([
      REDES_DE_PRUEBA.instagram,
      REDES_DE_PRUEBA.whatsapp,
      REDES_DE_PRUEBA.ubicacion,
      REDES_DE_PRUEBA.facebook,
    ]);
    for (const a of enlaces) {
      expect(a.getAttribute("target")).toBe("_blank");
      expect(a.getAttribute("rel")).toBe("noopener noreferrer");
      expect(a.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    }
    // Centrada: el medio de la fila coincide con el medio de la pantalla.
    const izquierda = enlaces[0]?.getBoundingClientRect().left ?? 0;
    const derecha = enlaces[3]?.getBoundingClientRect().right ?? 0;
    expect((izquierda + derecha) / 2).toBeCloseTo(window.innerWidth / 2, 0);
    // También en el índice y las secciones.
    await irAlIndice();
    expect(raiz().querySelectorAll('[class*="redes"] a')).toHaveLength(4);
  });

  it("cada ícono aparece solo si hay link", async () => {
    entorno();
    await abrir(libro({ redes: { ...REDES_DE_PRUEBA, instagram: null, ubicacion: null } }));
    expect(
      [...raiz().querySelectorAll('[class*="redes"] a')].map((a) => a.getAttribute("aria-label")),
    ).toEqual(["WhatsApp", "Facebook"]);
  });

  it("sin ninguna red no hay fila", async () => {
    entorno();
    await abrir(libro());
    expect(raiz().querySelector('[class*="redes"]')).toBeNull();
    expect(raiz().dataset["redes"]).toBe("no");
  });

  it("un link que no es https no se dibuja", async () => {
    entorno();
    await abrir(
      libro({
        redes: {
          instagram: "javascript:alert(1)",
          whatsapp: "http://wa.me/1",
          ubicacion: "https://maps.example/x",
          facebook: null,
        },
      }),
    );
    expect(
      [...raiz().querySelectorAll('[class*="redes"] a')].map((a) => a.getAttribute("href")),
    ).toEqual(["https://maps.example/x"]);
  });
});

/** Los cuatro tamaños que se prueban: el celular más chico, uno chico, uno común y escritorio. */
const PANTALLAS = [
  [320, 568],
  [360, 640],
  [390, 844],
  [1280, 800],
] as const;

describe.each(PANTALLAS)("PlantillaLibro en %i × %i", (ancho, alto) => {
  async function preparar(vista: VistaDeVidriera) {
    await page.viewport(ancho, alto);
    entorno();
    await abrir(vista, PORTAL);
  }

  function sinScrollHorizontal() {
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    expect(document.body.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    for (const hoja of raiz().querySelectorAll<HTMLElement>("[data-pagina]")) {
      expect(hoja.scrollWidth, hoja.dataset["pagina"]).toBeLessThanOrEqual(hoja.clientWidth + 1);
    }
  }

  it("sin scroll horizontal en la portada, el índice y una sección", async () => {
    await preparar(conSecciones(14, 6));
    sinScrollHorizontal();
    await irAlIndice();
    sinScrollHorizontal();
    await userEvent.keyboard("{ArrowRight}");
    await vi.waitFor(() => {
      expect(paginaActual()).toBe("seccion");
    });
    sinScrollHorizontal();
  });

  it("el índice de 14 secciones se recorre entero bajando: el último renglón queda sobre la barra de abajo", async () => {
    await preparar(conSecciones(14));
    await irAlIndice();
    const hoja = hojaActiva();
    hoja.scrollTop = hoja.scrollHeight;
    const ultimo = hoja.querySelector("ol li:last-child") as HTMLElement;
    expect(ultimo.textContent).toContain("14");
    await vi.waitFor(() => {
      expect(ultimo.getBoundingClientRect().bottom).toBeLessThanOrEqual(
        barra().getBoundingClientRect().top + 1,
      );
    });
    // Y se puede entrar a la última sección desde ahí.
    await userEvent.click(page.getByRole("link", { name: /^14 / }));
    await vi.waitFor(() => {
      expect(paginaActual()).toBe("seccion");
    });
  });

  it("una sección larga se recorre entera: el último ítem y la nota de IVA quedan sobre la barra", async () => {
    await preparar(conSecciones(2, 40));
    await irALaSeccion(1);
    const hoja = hojaActiva();
    hoja.scrollTop = hoja.scrollHeight;
    const nota = hoja.querySelector('[class*="iva"]') as HTMLElement;
    await vi.waitFor(() => {
      expect(nota.getBoundingClientRect().bottom).toBeLessThanOrEqual(
        barra().getBoundingClientRect().top + 1,
      );
    });
    const ultimo = hoja.querySelector("li:last-child") as HTMLElement;
    expect(ultimo.getBoundingClientRect().top).toBeGreaterThan(0);
  });

  it("el riel y el degradé se ven solo mientras hay contenido por recorrer y se ocultan al llegar al final", async () => {
    await preparar(conSecciones(2, 40));
    await irALaSeccion(1);
    const hoja = hojaActiva();
    // Arriba de todo: hay riel y hay más abajo.
    await vi.waitFor(() => {
      expect(riel().dataset["activo"]).toBe("si");
    });
    expect(degrade().dataset["activo"]).toBe("si");
    expect(riel().getAttribute("aria-hidden")).toBe("true");
    expect(degrade().getAttribute("aria-hidden")).toBe("true");
    const pulgar = riel().querySelector("i") as HTMLElement;
    const inicio = parseFloat(pulgar.style.top);
    // A mitad: el pulgar bajó.
    hoja.scrollTop = (hoja.scrollHeight - hoja.clientHeight) / 2;
    await vi.waitFor(() => {
      expect(parseFloat(pulgar.style.top)).toBeGreaterThan(inicio);
    });
    // Al final: el degradé se va; el riel sigue (la hoja sigue siendo desplazable) con el pulgar abajo.
    hoja.scrollTop = hoja.scrollHeight;
    await vi.waitFor(() => {
      expect(degrade().dataset["activo"]).toBe("no");
    });
    expect(riel().dataset["activo"]).toBe("si");
    expect(parseFloat(pulgar.style.top) + parseFloat(pulgar.style.height)).toBeCloseTo(100, 0);
    expect(parseFloat(getComputedStyle(degrade()).opacity)).toBeLessThanOrEqual(1);
  });

  it("una hoja que entra entera no muestra riel ni degradé", async () => {
    await page.viewport(ancho, Math.max(alto, 1400));
    entorno();
    await abrir(conSecciones(2, 1), PORTAL);
    await irALaSeccion(1);
    await vi.waitFor(() => {
      expect(riel().dataset["activo"]).toBe("no");
    });
    expect(degrade().dataset["activo"]).toBe("no");
    expect(getComputedStyle(riel()).opacity).toBe("0");
  });

  it("la hoja se enfoca con el teclado y baja con las flechas; el riel no es enfocable", async () => {
    await preparar(conSecciones(2, 40));
    await irALaSeccion(1);
    const hoja = hojaActiva();
    expect(hoja.getAttribute("tabindex")).toBe("0");
    hoja.focus();
    await userEvent.keyboard("{PageDown}");
    await vi.waitFor(() => {
      expect(hoja.scrollTop).toBeGreaterThan(0);
    });
    expect(riel().querySelector("[tabindex]")).toBeNull();
    expect(riel().querySelectorAll("a, button")).toHaveLength(0);
  });

  it("los botones y enlaces miden 44 px o más y se operan con el teclado", async () => {
    await preparar(libro({ redes: REDES_DE_PRUEBA }));
    const controles = [
      ...raiz().querySelectorAll<HTMLElement>(
        '[class*="barra"] button:not([disabled]), [class*="barra"] a',
      ),
    ];
    expect(controles.length).toBeGreaterThanOrEqual(6);
    for (const c of controles) {
      const r = c.getBoundingClientRect();
      expect(r.width, c.getAttribute("aria-label") ?? c.textContent ?? "").toBeGreaterThanOrEqual(
        44,
      );
      expect(r.height, c.getAttribute("aria-label") ?? c.textContent ?? "").toBeGreaterThanOrEqual(
        44,
      );
    }
    const portal = page.getByRole("link", { name: "← PORTAL" }).element().getBoundingClientRect();
    expect(portal.height).toBeGreaterThanOrEqual(44 - 4);
    page.getByRole("button", { name: "Índice" }).element().focus();
    await userEvent.keyboard("{Enter}");
    await vi.waitFor(() => {
      expect(paginaActual()).toBe("indice");
    });
  });

  it("sin violaciones de axe en la portada, el índice y una sección", async () => {
    await preparar(conSecciones(14, 6));
    expect(await violacionesDeAccesibilidad(document.body, { pagina: true })).toEqual([]);
    await irAlIndice();
    expect(await violacionesDeAccesibilidad(document.body, { pagina: true })).toEqual([]);
    await userEvent.keyboard("{ArrowRight}");
    await vi.waitFor(() => {
      expect(paginaActual()).toBe("seccion");
    });
    expect(await violacionesDeAccesibilidad(document.body, { pagina: true })).toEqual([]);
  });
});

describe("PlantillaLibro: el índice según el ancho (dueño, 02/12/2026, «A+B»)", () => {
  async function conIndice(ancho: number, alto: number, vista: VistaDeVidriera) {
    await page.viewport(ancho, alto);
    entorno();
    await abrir(vista, PORTAL);
    await irAlIndice();
    return [...hojaActiva().querySelectorAll<HTMLElement>("ol li")];
  }
  const izquierdosDe = (filas: readonly HTMLElement[]) =>
    new Set(filas.map((f) => Math.round(f.getBoundingClientRect().left)));

  it.each([
    [390, 844],
    [360, 640],
  ])(
    "en celular (%i×%i) el índice de 15 secciones con nombres largos va en UNA columna y los títulos arrancan alineados",
    async (ancho, alto) => {
      const base = conSecciones(15);
      const nombres = [
        "Bebidas sin alcohol (prueba)",
        "Entradas",
        "Pizzas y empanadas",
        "Clásicos",
      ];
      const vista = {
        ...base,
        secciones: base.secciones.map((s, i) => ({
          ...s,
          nombre: nombres[i % nombres.length] ?? s.nombre,
        })),
      };
      const filas = await conIndice(ancho, alto, vista);
      expect(filas.length).toBe(15);
      expect(izquierdosDe(filas).size).toBe(1);
      expect(new Set(filas.map((f) => Math.round(f.getBoundingClientRect().top))).size).toBe(15);
      // Los títulos arrancan todos en el mismo punto sea cual sea el número (ancho fijo y cifras tabulares).
      const titulos = filas.map((f) =>
        Math.round(
          (f.querySelector("a > span:last-child") as HTMLElement).getBoundingClientRect().left,
        ),
      );
      expect(new Set(titulos).size).toBe(1);
      const numero = filas[0]?.querySelector("a > span") as HTMLElement;
      expect(window.getComputedStyle(numero).fontVariantNumeric).toContain("tabular-nums");
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
      expect(await violacionesDeAccesibilidad()).toEqual([]);
    },
  );

  it.each([
    [700, 2],
    [1280, 3],
  ])(
    "desde 640 px el índice vuelve a varias columnas: a %i px, %i columnas",
    async (ancho, columnas) => {
      const filas = await conIndice(ancho, 900, conSecciones(15));
      expect(izquierdosDe(filas).size).toBe(columnas);
    },
  );
});

describe("PlantillaLibro: colores y contraste (maqueta v4)", () => {
  const FONDO = "#181818";

  function color(nombre: string): string {
    const crudo = getComputedStyle(raiz()).getPropertyValue(nombre).trim();
    return crudo;
  }

  it("la paleta es la de la maqueta: fondo #181818, acento #98bdbc y los tres textos", async () => {
    entorno();
    await abrir();
    expect(color("--libro-fondo")).toBe(FONDO);
    expect(color("--libro-acento")).toBe("#98bdbc");
    expect(color("--libro-texto")).toBe("#f5efe2");
    expect(color("--libro-tenue")).toBe("#cfc8b8");
    expect(color("--libro-etiqueta")).toBe("#b4d4d3");
    expect(getComputedStyle(raiz()).backgroundColor).toBe("rgb(24, 24, 24)");
  });

  it.each(["--libro-texto", "--libro-tenue", "--libro-etiqueta", "--libro-acento"])(
    "%s sobre el fondo llega a 7:1",
    async (nombre) => {
      entorno();
      await abrir();
      expect(contraste(color(nombre), FONDO)).toBeGreaterThanOrEqual(7);
    },
  );

  it("el fondo es el mismo en la portada, el índice y las secciones", async () => {
    entorno();
    await abrir();
    expect(getComputedStyle(enlaceBarra()).backgroundColor).toBeDefined();
    for (const pagina of ["portada", "indice", "seccion"]) {
      const hoja = raiz().querySelector(`[data-pagina="${pagina}"]`) as HTMLElement;
      const fondo = getComputedStyle(hoja).backgroundColor;
      expect(["rgb(24, 24, 24)", "rgba(0, 0, 0, 0)"]).toContain(fondo);
    }
  });

  function enlaceBarra(): HTMLElement {
    return barra();
  }

  it("todo texto de las hojas se pinta con un color de la paleta a 7:1 o más sobre el fondo", async () => {
    entorno();
    await abrir(libro({ redes: REDES_DE_PRUEBA }), PORTAL);
    await irALaSeccion(1);
    const paleta = new Set(
      ["--libro-texto", "--libro-tenue", "--libro-etiqueta", "--libro-acento"].map(color),
    );
    const rgb = (hex: string) => {
      const n = parseInt(hex.slice(1), 16);
      return `rgb(${n >> 16}, ${(n >> 8) & 255}, ${n & 255})`;
    };
    const permitidos = new Set([...paleta].map(rgb));
    const visibles = [...raiz().querySelectorAll<HTMLElement>("*")].filter(
      (el) =>
        el.closest("[inert]") === null &&
        [...el.childNodes].some(
          (n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? "").trim() !== "",
        ),
    );
    expect(visibles.length).toBeGreaterThan(5);
    for (const el of visibles) {
      expect(permitidos.has(getComputedStyle(el).color), `${el.className}: ${el.textContent}`).toBe(
        true,
      );
    }
  });
});

/** Una imagen SVG en una dirección `data:` (el logo y la portada de prueba: colores exactos, sin pedidos de red). */
function svgEnLinea(ancho: number, alto: number, dibujo: string): string {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${ancho} ${alto}' width='${ancho}' height='${alto}'>${dibujo}</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/** Un logo de un solo color (121,125,98), como el del hotel. */
const pngLiso = (): string =>
  svgEnLinea(64, 64, "<rect width='64' height='64' fill='rgb(121,125,98)'/>");

/** Una portada de prueba: el fondo (51,55,54) con un arco del mismo verde que el logo (125,129,104), como la del hotel (maqueta v4). */
const portadaConArco = (ancho: number, alto: number): string =>
  svgEnLinea(
    ancho,
    alto,
    `<rect width='${ancho}' height='${alto}' fill='rgb(51,55,54)'/><ellipse cx='${ancho / 2}' cy='${alto * 0.55}' rx='${ancho * 0.4}' ry='${alto * 0.5}' fill='rgb(125,129,104)'/>`,
  );

describe("PlantillaLibro: el logo se distingue del arco de la portada (3:1 o más)", () => {
  function luminancia([r, g, b]: readonly number[]): number {
    const canal = (v: number) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * canal(r ?? 0) + 0.7152 * canal(g ?? 0) + 0.0722 * canal(b ?? 0);
  }
  const razon = (a: readonly number[], b: readonly number[]) => {
    const [x, y] = [luminancia(a), luminancia(b)].sort((p, q) => q - p);
    return ((x ?? 0) + 0.05) / ((y ?? 0) + 0.05);
  };

  it.each(PANTALLAS)(
    "con la portada y el logo del hotel (arco verde detrás del logo) en %i × %i",
    async (ancho, alto) => {
      await page.viewport(ancho, alto);
      entorno();
      const logo = pngLiso();
      const portada = portadaConArco(Math.max(ancho, 400), Math.max(alto, 600));
      await abrir(libro({ portada, logo }));
      const imagen = enRaiz<HTMLImageElement>("img[data-logo]") as HTMLImageElement;
      await vi.waitFor(() => {
        expect(imagen.complete && imagen.naturalWidth > 0).toBe(true);
      });
      const caja = imagen.getBoundingClientRect();
      // Sin guardar archivo (`save: false`) devuelve la imagen como texto base64.
      const captura = await page.screenshot({ save: false, base64: true });
      const bytes = Uint8Array.from(atob(captura), (letra) => letra.charCodeAt(0));
      const bitmap = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
      const lienzo = new OffscreenCanvas(bitmap.width, bitmap.height);
      const c = lienzo.getContext("2d", {
        willReadFrequently: true,
      }) as OffscreenCanvasRenderingContext2D;
      c.drawImage(bitmap, 0, 0);
      const escala = bitmap.width / window.innerWidth;
      const pixel = (x: number, y: number) =>
        [...c.getImageData(Math.round(x * escala), Math.round(y * escala), 1, 1).data].slice(0, 3);
      const centro = pixel(caja.left + caja.width / 2, caja.top + caja.height / 2);
      // Lo que rodea al logo: pegado a cada lado (6 px afuera), donde el halo lo separa del arco.
      const vecinos = [
        pixel(caja.left - 6, caja.top + caja.height / 2),
        pixel(caja.right + 6, caja.top + caja.height / 2),
        pixel(caja.left + caja.width / 2, caja.top - 6),
        pixel(caja.left + caja.width / 2, caja.bottom + 6),
      ];
      for (const v of vecinos) {
        expect(
          razon(centro, v),
          `logo ${centro.join(",")} contra ${v.join(",")}`,
        ).toBeGreaterThanOrEqual(3);
      }
    },
  );
});

describe("PlantillaLibro: familias (FAM-2c/2d; maqueta familias.html, estado por estado)", () => {
  const producto = (nombre: string, n: number, precio: string, medidas: [string, string][] = []) =>
    productoDePrueba(nombre, 800 + n, {
      precioEnLista: precio,
      tamanos: medidas.map(([m, p]) => ({ nombre: m, precio: p })),
    });
  const agua = producto("Agua 500 cc", 1, "$ 1.000");
  const jugo = producto("Jugo de naranja", 2, "$ 2.500");
  const zero = producto("Coca-Cola Zero 500 cc", 3, "$ 2.200");
  const pomelo = producto("Aquarius Pomelo 500 cc", 4, "$ 2.200");
  const sprite = producto("Sprite 500 cc", 5, "$ 2.200");
  const espresso = producto("Espresso", 6, "desde $ 2.000", [
    ["Chico", "$ 2.000"],
    ["Mediano", "$ 2.300"],
    ["Grande", "$ 2.600"],
  ]);
  const lagrima = producto("Lágrima", 7, "desde $ 2.200", [
    ["Chico", "$ 2.200"],
    ["Mediano", "$ 2.500"],
    ["Grande", "$ 2.800"],
  ]);
  const latte = producto("Latte", 8, "desde $ 2.600", [
    ["Chico", "$ 2.600"],
    ["Grande", "$ 3.200"],
  ]);
  const rubia = producto("Cerveza rubia", 9, "desde $ 3.000", [
    ["Chico", "$ 3.000"],
    ["Mediano", "$ 3.800"],
    ["Grande", "$ 4.500"],
    ["Jarra", "$ 9.000"],
  ]);
  const negra = producto("Cerveza negra", 10, "desde $ 3.200", [
    ["Chico", "$ 3.200"],
    ["Mediano", "$ 4.000"],
    ["Grande", "$ 4.700"],
    ["Jarra", "$ 9.500"],
  ]);
  type Familia = NonNullable<VistaDeSeccion["familias"]>[number];
  const miembros = (...ps: [VistaDeProducto, string | null][]) =>
    ps.map(([p, n]) => ({ producto: p, nombreEnLaFamilia: n }));

  function carta(
    productos: VistaDeProducto[],
    familias: Familia[],
    modelo: VistaDeVidriera["modelo"] = "LIBRO",
  ): VistaDeVidriera {
    return {
      ...vidrieraDePrueba({ modelo }),
      secciones: [{ id: "bebidas", nombre: "Bebidas", productos, familias }],
      totalDeProductos: productos.length,
    };
  }
  const gaseosas: Familia = {
    nombre: "Gaseosa 500 cc",
    forma: { tipo: "LINEA", precio: "$ 2.200", aparte: [] },
    productos: miembros([zero, "Coca-Cola"], [sprite, "Sprite"], [pomelo, null]),
  };
  const cafe: Familia = {
    nombre: "Café",
    forma: {
      tipo: "TABLA",
      medidas: ["Chico", "Mediano", "Grande"],
      celdas: [
        ["$ 2.000", "$ 2.300", "$ 2.600"],
        ["$ 2.200", "$ 2.500", "$ 2.800"],
        ["$ 2.600", null, "$ 3.200"],
      ],
    },
    productos: miembros([espresso, "Espresso"], [lagrima, "Lágrima"], [latte, null]),
  };
  const cervezas: Familia = {
    nombre: "Cerveza",
    forma: { tipo: "LISTA" },
    productos: miembros([rubia, "Rubia"], [negra, null]),
  };

  const hoja = () => hojaActiva();
  const precios = () =>
    Array.from(hoja().querySelectorAll("[class*='precio']")).map((e) => e.textContent);

  it("Gaseosas, una línea: el nombre de la familia y el precio una vez; debajo los nombres en un renglón corrido, sin precio", async () => {
    entorno();
    await abrir(carta([agua, zero, jugo, sprite, pomelo], [gaseosas]));
    await irALaSeccion(1);
    const titulo = hoja().querySelector("h3") as HTMLElement;
    expect(titulo.textContent).toBe("Gaseosa 500 cc");
    expect(titulo.nextElementSibling?.textContent).toBe("$ 2.200");
    const nombres = titulo.parentElement?.nextElementSibling as HTMLElement;
    expect(nombres.tagName).toBe("P");
    expect(nombres.textContent).toBe("Coca-Cola, Sprite, Aquarius Pomelo 500 cc");
    // Es el estilo de la descripción de un producto (la clase `descripcion` del Libro), y no es una lista ni lleva precio ni enlaces.
    expect(nombres.className).toContain("descripcion");
    expect(nombres.querySelector("a, ul, li")).toBeNull();
    // Los sueltos siguen en su lugar con su precio; los de la familia no se repiten como sueltos.
    expect(precios()).toEqual(["$ 1.000", "$ 2.200", "$ 2.500"]);
    expect(
      Array.from(hoja().querySelectorAll("a[data-segmento]")).map((a) => a.textContent),
    ).toEqual(["Agua 500 cc", "Jugo de naranja"]);
    expect(
      Array.from(hoja().querySelectorAll("h3, a[data-segmento]")).map((e) => e.textContent),
    ).toEqual(["Agua 500 cc", "Gaseosa 500 cc", "Jugo de naranja"]);
  });

  it("Gaseosas, una línea: un nombre largo que no entra envuelve a la renglón siguiente, sin cortarse", async () => {
    entorno();
    const largo =
      "Una gaseosa con un nombre larguísimo que no entra en un solo renglón del teléfono";
    const f: Familia = {
      ...gaseosas,
      productos: miembros([zero, largo], [sprite, "Sprite"], [pomelo, null]),
    };
    await page.viewport(320, 700);
    await abrir(carta([zero, sprite, pomelo], [f]));
    await irALaSeccion(1);
    const nombres = (hoja().querySelector("h3") as HTMLElement).parentElement
      ?.nextElementSibling as HTMLElement;
    expect(nombres.textContent).toContain(largo);
    const estilo = getComputedStyle(nombres);
    expect(estilo.whiteSpace).not.toBe("nowrap");
    expect(estilo.overflow).toBe("visible");
    expect(estilo.textOverflow).toBe("clip");
    expect(nombres.scrollWidth).toBeLessThanOrEqual(nombres.clientWidth);
    expect(nombres.getBoundingClientRect().height).toBeGreaterThan(
      parseFloat(estilo.lineHeight) * 1.5,
    );
  });

  it("Descripción con precios distintos: el producto con otro precio va aparte debajo de la línea, con su nombre y su precio", async () => {
    entorno();
    const fanta = producto("Fanta 500 cc", 11, "$ 2.400");
    const f: Familia = {
      nombre: "Gaseosa 500 cc",
      forma: {
        tipo: "LINEA",
        precio: "$ 2.200",
        aparte: [{ producto: fanta, nombreEnLaFamilia: "Fanta" }],
      },
      productos: miembros([zero, "Coca-Cola"], [sprite, "Sprite"], [fanta, "Fanta"]),
    };
    await abrir(carta([zero, sprite, fanta], [f]));
    await irALaSeccion(1);
    const titulo = hoja().querySelector("h3") as HTMLElement;
    expect(titulo.nextElementSibling?.textContent).toBe("$ 2.200");
    const nombres = titulo.parentElement?.nextElementSibling as HTMLElement;
    expect(nombres.textContent).toBe("Coca-Cola, Sprite");
    const aparte = hoja().querySelector("li li") as HTMLElement;
    expect(aparte.querySelector("a")?.textContent).toBe("Fanta");
    expect(aparte.querySelector("[class*='precio']")?.textContent).toBe("$ 2.400");
    expect(hoja().querySelectorAll("a[data-segmento]")).toHaveLength(1);
    expect(precios()).toEqual(["$ 2.200", "$ 2.400"]);
  });

  it("En fila: el título y una línea por producto con su nombre dentro de la familia y su precio", async () => {
    entorno();
    const f: Familia = {
      nombre: "Gaseosa 500 cc",
      forma: { tipo: "EN_FILA" },
      productos: miembros([zero, "Coca-Cola"], [sprite, null]),
    };
    await abrir(carta([zero, sprite], [f]));
    await irALaSeccion(1);
    const titulo = hoja().querySelector("h3") as HTMLElement;
    expect(titulo.textContent).toBe("Gaseosa 500 cc");
    const grupo = hoja().querySelector(`ul[aria-labelledby="${titulo.id}"]`) as HTMLElement;
    expect(
      Array.from(grupo.querySelectorAll("li")).map((li) => [
        li.querySelector("a")?.textContent,
        li.querySelector("[class*='precio']")?.textContent,
      ]),
    ).toEqual([
      ["Coca-Cola", "$ 2.200"],
      ["Sprite 500 cc", "$ 2.200"],
    ]);
  });

  it("Café, tabla: el encabezado lleva el nombre de la familia y las medidas; cada fila, el producto con su precio por medida; la medida que falta queda vacía", async () => {
    entorno();
    await abrir(carta([espresso, lagrima, latte, agua], [cafe]));
    await irALaSeccion(1);
    const tabla = hoja().querySelector("table") as HTMLTableElement;
    expect(Array.from(tabla.querySelectorAll("thead th")).map((th) => th.textContent)).toEqual([
      "Café",
      "Chico",
      "Mediano",
      "Grande",
    ]);
    expect(
      Array.from(tabla.querySelectorAll("tbody tr")).map((tr) =>
        Array.from(tr.children).map((c) => c.textContent),
      ),
    ).toEqual([
      ["Espresso", "$ 2.000", "$ 2.300", "$ 2.600"],
      ["Lágrima", "$ 2.200", "$ 2.500", "$ 2.800"],
      ["Latte", "$ 2.600", "—", "$ 3.200"],
    ]);
    expect(
      tabla.querySelectorAll("tbody tr:nth-child(3) td")[1]?.querySelector("[aria-hidden='true']"),
    ).not.toBeNull();
    // El nombre completo sigue siendo la dirección de cada producto; el corto solo se ve.
    const enlace = tabla.querySelector(`a[data-segmento="${latte.segmento}"]`) as HTMLAnchorElement;
    expect(enlace.textContent).toBe("Latte");
    expect(enlace.getAttribute("href")).toBe(latte.href);
    expect(hoja().querySelectorAll("a[data-segmento]")).toHaveLength(4);
  });

  it("Café, tabla: tocar el nombre de una fila abre la tarjeta del producto y no pierde el lugar", async () => {
    entorno();
    await abrir(carta([espresso, lagrima, latte], [cafe]));
    await irALaSeccion(1);
    await userEvent.click(page.getByRole("link", { name: "Lágrima" }));
    await expect.element(page.getByRole("dialog")).toBeVisible();
  });

  it("Más de 3 medidas, lista: un título y una línea por producto con el precio de cada medida con su nombre", async () => {
    entorno();
    await abrir(carta([rubia, negra], [cervezas]));
    await irALaSeccion(1);
    expect(hoja().querySelector("table")).toBeNull();
    const titulo = hoja().querySelector("h3") as HTMLElement;
    expect(titulo.textContent).toBe("Cerveza");
    const grupo = hoja().querySelector(`ul[aria-labelledby="${titulo.id}"]`) as HTMLElement;
    expect(
      Array.from(grupo.querySelectorAll("li")).map((li) => [
        li.querySelector("a")?.textContent,
        li.querySelector("p")?.textContent?.replaceAll("\u00a0", " "),
      ]),
    ).toEqual([
      ["Rubia", "Chico $ 3.000 · Mediano $ 3.800 · Grande $ 4.500 · Jarra $ 9.000"],
      ["Cerveza negra", "Chico $ 3.200 · Mediano $ 4.000 · Grande $ 4.700 · Jarra $ 9.500"],
    ]);
    expect(precios()).toEqual([]);
  });

  it("Más de 3 medidas, lista: cada medida con su precio no se parte (espacio de no corte) y el renglón solo corta entre medidas", async () => {
    entorno();
    await abrir(carta([rubia, negra], [cervezas]));
    await irALaSeccion(1);
    const linea = hoja().querySelector("ul li p") as HTMLElement;
    expect(linea.textContent?.split(" · ")).toEqual([
      "Chico\u00a0$\u00a03.000",
      "Mediano\u00a0$\u00a03.800",
      "Grande\u00a0$\u00a04.500",
      "Jarra\u00a0$\u00a09.000",
    ]);
  });

  it("sin familias agrupadas (precios distintos, apagada, un miembro…) la sección sale como siempre: cada producto suelto con su nombre completo y su precio", async () => {
    entorno();
    await abrir(carta([zero, sprite, jugo], []));
    await irALaSeccion(1);
    expect(hoja().querySelector("h3, table")).toBeNull();
    expect(
      Array.from(hoja().querySelectorAll("li[class*='item']")).map((li) => [
        li.querySelector("a")?.textContent,
        li.querySelector("[class*='precio']")?.textContent,
      ]),
    ).toEqual([
      ["Coca-Cola Zero 500 cc", "$ 2.200"],
      ["Sprite 500 cc", "$ 2.200"],
      ["Jugo de naranja", "$ 2.500"],
    ]);
  });

  it("una sección sin la clave `familias` sale idéntica a antes", async () => {
    entorno();
    await abrir(conSecciones(2));
    await irALaSeccion(1);
    expect(hoja().querySelector("h3")).toBeNull();
    expect(hoja().querySelectorAll("li[class*='item']")).toHaveLength(3);
  });

  it.each([
    ["LISTA", "una línea", [agua, zero, jugo, sprite, pomelo], gaseosas],
    ["LISTA", "tabla", [espresso, lagrima, latte], cafe],
    ["LISTA", "lista", [rubia, negra], cervezas],
    ["CUADRICULA", "una línea", [agua, zero, jugo, sprite, pomelo], gaseosas],
    ["CUADRICULA", "tabla", [espresso, lagrima, latte], cafe],
    ["CUADRICULA", "lista", [rubia, negra], cervezas],
  ] as const)(
    "con %s (familia en %s) los productos siguen sueltos con su nombre completo, sin grupo",
    async (modelo, _estado, productos, familia) => {
      entorno();
      await abrir(carta([...productos], [familia], modelo));
      for (const p of productos) {
        const enlace = document.querySelector(`a[data-segmento="${p.segmento}"]`);
        expect(enlace?.textContent).toContain(p.nombre);
      }
      expect(document.querySelector("h3, table")).toBeNull();
    },
  );

  it.each([
    ["una línea", [agua, zero, jugo, sprite, pomelo], gaseosas],
    ["tabla", [espresso, lagrima, latte], cafe],
    ["lista", [rubia, negra], cervezas],
  ] as const)(
    "la hoja con la familia (%s) no tiene violaciones de accesibilidad",
    async (_estado, productos, familia) => {
      entorno();
      await abrir(carta([...productos], [familia]));
      await irALaSeccion(1);
      expect(await violacionesDeAccesibilidad(document.body, { pagina: true })).toEqual([]);
    },
  );
});
