import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import "../../web/ui/tokens.css";
import type { AspectoDeSubmarca, ColoresDeSubmarca } from "../logica/submarca";
import { VistaPreviaDeIngreso } from "./vista-previa-de-ingreso.cliente";

/**
 * La vista previa del ingreso en Chromium: los cuatro estilos se distinguen, y la superficie, las esquinas, los títulos y el ingreso (elecciones aparte) se siguen viendo con cualquiera de ellos.
 * Los títulos en color de marca se leen aun con un principal muy claro.
 */
const CATALOGO = {
  superficies: [
    { valor: "NEUTRA", fondo: "#ffffff", superficie: "#f3f5f7" },
    { valor: "CALIDA", fondo: "#fbf7f1", superficie: "#f3eadc" },
  ],
  pares: [],
};
const OSCURA: ColoresDeSubmarca = {
  primary: "#1f4e79",
  onPrimary: "#ffffff",
  secondary: "",
  accent: "#d97706",
};
const CLARA: ColoresDeSubmarca = {
  primary: "#fde047",
  onPrimary: "#1b1f24",
  secondary: "",
  accent: "#be185d",
};
const ESTILOS = ["CLARO_CON_BORDES", "MODERNO", "CLASICO", "LUDICO"] as const;
type Estilo = (typeof ESTILOS)[number];

const aspecto = (cambios: Partial<AspectoDeSubmarca>): AspectoDeSubmarca => ({
  estilo: "CLARO_CON_BORDES",
  superficie: "NEUTRA",
  esquinas: "SUAVE",
  titulos: "SANS",
  ingreso: "DIVIDIDO",
  ...cambios,
});

async function mostrar(cambios: Partial<AspectoDeSubmarca>, colores = OSCURA) {
  const hecho = await render(
    <VistaPreviaDeIngreso
      nombre="Marca del sur"
      colores={colores}
      aspecto={aspecto(cambios)}
      catalogo={CATALOGO}
    />,
  );
  const raiz = page.getByRole("img", { name: "Vista previa del ingreso" }).element() as HTMLElement;
  const hijos = [...raiz.children] as HTMLElement[];
  // Sin panel (ingreso centrado) la tarjeta es el único hijo.
  const tarjeta = hijos.at(-1) as HTMLElement;
  const panel = hijos[0] as HTMLElement;
  const textos = [...tarjeta.children] as HTMLElement[];
  return {
    ...hecho,
    raiz,
    panel,
    tarjeta,
    nombre: textos[0] as HTMLElement,
    boton: textos.at(-1) as HTMLElement,
  };
}

/** El color computado (puede venir en `oklch`) pasado a sRGB pintándolo en un lienzo. */
function rgb(color: string): [number, number, number] {
  const lienzo = document.createElement("canvas");
  lienzo.width = lienzo.height = 1;
  const g = lienzo.getContext("2d") as CanvasRenderingContext2D;
  g.fillStyle = color;
  g.fillRect(0, 0, 1, 1);
  const [r, v, a] = g.getImageData(0, 0, 1, 1).data;
  return [r as number, v as number, a as number];
}
const luz = (c: readonly number[]) =>
  c.reduce((suma, canal, i) => {
    const x = canal / 255;
    const lineal = x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
    return suma + lineal * ([0.2126, 0.7152, 0.0722][i] as number);
  }, 0);
const contraste = (a: string, b: string) => {
  const [claro, oscuro] = [luz(rgb(a)), luz(rgb(b))].sort((x, y) => y - x) as [number, number];
  return (claro + 0.05) / (oscuro + 0.05);
};
const css = (e: Element) => getComputedStyle(e);
const esTransparente = (color: string) => color === "rgba(0, 0, 0, 0)";

describe("los cuatro estilos de la vista previa", () => {
  it("cada estilo se ve distinto", async () => {
    const huellas: string[] = [];
    for (const estilo of ESTILOS) {
      const v = await mostrar({ estilo });
      huellas.push(
        [
          css(v.tarjeta).borderTopStyle,
          css(v.tarjeta).borderTopWidth,
          css(v.tarjeta).boxShadow,
          css(v.boton).backgroundColor,
          css(v.raiz).backgroundColor,
        ].join("|"),
      );
      await v.unmount();
    }
    expect(new Set(huellas).size).toBe(ESTILOS.length);
  });

  it("claro con bordes: marco de 1 px, sin sombra y botón pleno de la marca", async () => {
    const v = await mostrar({ estilo: "CLARO_CON_BORDES" });
    expect(css(v.tarjeta).borderTopWidth).toBe("1px");
    expect(css(v.tarjeta).boxShadow).toBe("none");
    expect(css(v.boton).backgroundColor).toBe("rgb(31, 78, 121)");
  });

  it("moderno: botón y panel casi negros, sin sombra; la marca queda en el nombre del panel y se lee", async () => {
    const v = await mostrar({ estilo: "MODERNO" });
    expect(css(v.boton).backgroundColor).toBe("rgb(17, 19, 23)");
    expect(css(v.panel).backgroundColor).toBe("rgb(17, 19, 23)");
    expect(css(v.tarjeta).boxShadow).toBe("none");
    expect(css(v.raiz).backgroundColor).toBe("rgb(247, 248, 249)");
    const nombreDelPanel = v.panel.firstElementChild as Element;
    expect(contraste(css(nombreDelPanel).color, "rgb(17, 19, 23)")).toBeGreaterThanOrEqual(4.5);
  });

  it("clásico: sin caja y doble raya de la marca arriba", async () => {
    const v = await mostrar({ estilo: "CLASICO" });
    expect(css(v.tarjeta).borderTopStyle).toBe("double");
    expect(css(v.tarjeta).borderLeftWidth).toBe("0px");
    expect(esTransparente(css(v.tarjeta).backgroundColor)).toBe(true);
  });

  it("lúdico: marco de 3 px con relieve, rayas en el panel y subrayado ondulado", async () => {
    const v = await mostrar({ estilo: "LUDICO" });
    expect(css(v.tarjeta).borderTopWidth).toBe("3px");
    expect(css(v.tarjeta).boxShadow).not.toBe("none");
    expect(css(v.panel).backgroundImage).toContain("repeating-linear-gradient");
    expect(css(v.nombre).textDecorationStyle).toBe("wavy");
  });

  it.each(ESTILOS)("%s: las esquinas y los títulos elegidos se siguen viendo", async (estilo) => {
    const recta = await mostrar({ estilo, esquinas: "RECTA", titulos: "SERIF" });
    for (const e of [recta.tarjeta, recta.boton]) expect(css(e).borderTopLeftRadius).toBe("0px");
    expect(css(recta.nombre).fontFamily).toContain("Georgia");
    await recta.unmount();
    const redonda = await mostrar({ estilo, esquinas: "REDONDEADA" });
    expect(css(redonda.boton).borderTopLeftRadius).not.toBe("0px");
    expect(css(redonda.nombre).fontFamily).not.toContain("Georgia");
  });

  it.each(ESTILOS)("%s: la superficie elegida manda sobre el fondo del estilo", async (estilo) => {
    const v = await mostrar({ estilo, superficie: "CALIDA" });
    expect(css(v.raiz).backgroundColor).toBe("rgb(251, 247, 241)");
  });

  it.each(ESTILOS)("%s: el ingreso centrado no lleva panel", async (estilo) => {
    const v = await mostrar({ estilo, ingreso: "CENTRADO" });
    expect(v.raiz.children).toHaveLength(1);
  });

  it.each(
    (["CLASICO", "LUDICO"] as readonly Estilo[]).flatMap((estilo) =>
      [OSCURA, CLARA].map((colores) => ({ estilo, colores, principal: colores.primary })),
    ),
  )(
    "$estilo con principal $principal: el título en color de marca se lee sobre su fondo",
    async ({ estilo, colores }) => {
      const v = await mostrar({ estilo }, colores);
      const propio = css(v.tarjeta).backgroundColor;
      const fondo = esTransparente(propio) ? css(v.raiz).backgroundColor : propio;
      expect(contraste(css(v.nombre).color, fondo)).toBeGreaterThanOrEqual(4.5);
    },
  );
});
