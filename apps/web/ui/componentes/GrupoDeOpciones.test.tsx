import { useState } from "react";
import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { matrizDeEstados, verificarFoco, violacionesDeAccesibilidad } from "../pruebas/ayudas";
import { GrupoDeOpciones, type OpcionDelGrupo } from "./GrupoDeOpciones";

const opciones: readonly OpcionDelGrupo[] = [
  { id: "a", etiqueta: "Papas fritas", nota: undefined },
  { id: "b", etiqueta: "Huevo frito", nota: "+ $ 600,00" },
  { id: "c", etiqueta: "Panceta", nota: "+ $ 600,00", deshabilitada: true },
];

function Probado(props: {
  varias: boolean;
  etiquetaSinElegir?: string;
  deshabilitado?: boolean;
  ocultarNombre?: boolean;
  aclaracion?: string;
  notaDelGrupo?: string;
  inicial?: readonly string[];
  alCambiarFuera?: (v: readonly string[]) => void;
}) {
  const [valor, setValor] = useState<readonly string[]>(props.inicial ?? []);
  return (
    <GrupoDeOpciones
      dato="eleccion-de-opcion-de-venta"
      nombre="Guarnición"
      opciones={opciones}
      valor={valor}
      alCambiar={(v) => {
        setValor(v);
        props.alCambiarFuera?.(v);
      }}
      varias={props.varias}
      etiquetaSinElegir={props.etiquetaSinElegir}
      deshabilitado={props.deshabilitado ?? false}
      ocultarNombre={props.ocultarNombre ?? false}
      aclaracion={props.aclaracion}
      notaDelGrupo={props.notaDelGrupo}
    />
  );
}

describe("GrupoDeOpciones", () => {
  it("una sola elección: botones de opción dentro de un grupo con nombre; elegir otra reemplaza", async () => {
    await render(<Probado varias={false} />);
    await expect.element(page.getByRole("group", { name: "Guarnición" })).toBeVisible();
    const papas = page.getByRole("radio", { name: "Papas fritas" });
    const huevo = page.getByRole("radio", { name: /Huevo frito/ });
    await userEvent.click(papas);
    await expect.element(papas).toBeChecked();
    await userEvent.click(huevo);
    await expect.element(huevo).toBeChecked();
    await expect.element(papas).not.toBeChecked();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("varias a la vez: casillas que se tildan y destildan sin tocar las demás", async () => {
    const cambios: (readonly string[])[] = [];
    await render(<Probado varias alCambiarFuera={(v) => cambios.push(v)} />);
    await userEvent.click(page.getByRole("checkbox", { name: "Papas fritas" }));
    await userEvent.click(page.getByRole("checkbox", { name: /Huevo frito/ }));
    await userEvent.click(page.getByRole("checkbox", { name: "Papas fritas" }));
    expect(cambios).toEqual([["a"], ["a", "b"], ["b"]]);
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("la nota de cada opción (el recargo) se lee junto a su nombre", async () => {
    await render(<Probado varias={false} />);
    await expect.element(page.getByRole("radio", { name: "Huevo frito + $ 600,00" })).toBeVisible();
  });

  it("una opción deshabilitada se ve y se lee como tal y no se puede elegir", async () => {
    const cambios: (readonly string[])[] = [];
    await render(<Probado varias={false} alCambiarFuera={(v) => cambios.push(v)} />);
    const panceta = page.getByRole("radio", { name: /Panceta/ });
    await expect.element(panceta).toBeDisabled();
    await userEvent.click(page.getByText("Panceta"), { force: true });
    expect(cambios).toEqual([]);
  });

  it("con «sin elegir» el grupo puede volver a quedar vacío", async () => {
    await render(<Probado varias={false} etiquetaSinElegir="Sin elegir" inicial={["a"]} />);
    await expect.element(page.getByRole("radio", { name: "Papas fritas" })).toBeChecked();
    await userEvent.click(page.getByRole("radio", { name: "Sin elegir" }));
    await expect.element(page.getByRole("radio", { name: "Sin elegir" })).toBeChecked();
    await expect.element(page.getByRole("radio", { name: "Papas fritas" })).not.toBeChecked();
  });

  it("sin «sin elegir» no se ofrece esa opción, y con varias nunca se ofrece", async () => {
    await render(<Probado varias={false} />);
    expect(page.getByRole("radio").elements()).toHaveLength(3);
    await render(<Probado varias etiquetaSinElegir="Sin elegir" />);
    expect(page.getByRole("radio", { name: "Sin elegir" }).elements()).toHaveLength(0);
  });

  it("el nombre oculto lo lee el lector de pantalla pero no se ve", async () => {
    await render(<Probado varias={false} ocultarNombre />);
    const grupo = page.getByRole("group", { name: "Guarnición" });
    expect(grupo.element()).not.toBeNull();
    const leyenda = grupo.element().querySelector("legend");
    expect(leyenda).not.toBeNull();
    expect(leyenda?.getBoundingClientRect().width).toBeLessThanOrEqual(1);
  });

  it("con «aclaración» se lee junto al nombre, dentro de la misma leyenda del grupo", async () => {
    await render(<Probado varias={false} aclaracion="(obligatorio)" />);
    await expect
      .element(page.getByRole("group", { name: "Guarnición (obligatorio)" }))
      .toBeVisible();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("con «nota del grupo» se lee dentro del grupo, antes de las opciones; sin ella, no hay nada", async () => {
    await render(<Probado varias={false} notaDelGrupo="Sin elegir" />);
    const grupo = page.getByRole("group", { name: "Guarnición" });
    await expect.element(grupo.getByText("Sin elegir", { exact: true })).toBeVisible();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("sin «nota del grupo» no se dibuja ninguna línea aparte", async () => {
    await render(<Probado varias={false} />);
    await expect.element(page.getByRole("group", { name: "Guarnición" })).toBeVisible();
    expect(document.querySelectorAll("fieldset p")).toHaveLength(0);
  });

  it("sin «aclaración» el nombre del grupo queda solo, como antes", async () => {
    await render(<Probado varias={false} />);
    await expect
      .element(page.getByRole("group", { name: "Guarnición", exact: true }))
      .toBeVisible();
    expect(page.getByText("(obligatorio)").elements()).toHaveLength(0);
  });

  it("el objetivo táctil de cada opción es de 3 rem como mínimo", async () => {
    await render(<Probado varias={false} />);
    const fila = page.getByRole("radio", { name: "Papas fritas" }).element().closest("label");
    expect(fila?.getBoundingClientRect().height).toBeGreaterThanOrEqual(48);
  });
});

matrizDeEstados("GrupoDeOpciones", {
  normal: async () => {
    await render(<Probado varias={false} />);
    await expect.element(page.getByRole("radio", { name: "Papas fritas" })).toBeEnabled();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  },
  foco: async () => {
    await render(<Probado varias={false} />);
    await verificarFoco(page.getByRole("radio", { name: "Papas fritas" }).element() as HTMLElement);
  },
  cargando: {
    noAplica:
      "el grupo no carga por sí mismo: las opciones llegan ya resueltas de la pantalla que lo arma",
  },
  error: {
    noAplica:
      "no tiene error propio: la pantalla apaga «Agregar» mientras falte una opción obligatoria",
  },
  deshabilitado: async () => {
    await render(<Probado varias={false} deshabilitado />);
    await expect.element(page.getByRole("radio", { name: "Papas fritas" })).toBeDisabled();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  },
});

describe("las casillas del grupo", () => {
  it("usan el color de la acción principal, no el del navegador, y las cifras son de ancho parejo", async () => {
    await render(<Probado varias />);
    const casilla = document.querySelector("input") as HTMLInputElement;
    expect(getComputedStyle(casilla).accentColor).not.toBe("auto");
    expect(getComputedStyle(document.body).fontVariantNumeric).toBe("tabular-nums");
  });
});

describe("con letra grande en un celular de 360 px", () => {
  /** Las etiquetas largas de las pantallas que usan el componente, y los importes más grandes que puede llevar de nota. */
  const largas: readonly OpcionDelGrupo[] = [
    { id: "a", etiqueta: "Transferencia Bancaria", nota: undefined },
    { id: "b", etiqueta: "Administrador", nota: undefined },
    { id: "c", etiqueta: "20/12/2026", nota: "$ 9.259.258,89" },
  ];

  it.each([
    ["system-ui", 16],
    ["system-ui", 24],
    ["system-ui", 28],
    ['"DejaVu Sans"', 16],
    ['"DejaVu Sans"', 24],
    ['"DejaVu Sans"', 28],
  ])(
    "fuente %s de %i px: la etiqueta al lado de su casilla y la nota entera y adentro",
    async (fuente, letra) => {
      document.documentElement.style.setProperty("--tipo-familia-cuerpo", fuente);
      document.documentElement.style.fontSize = `${String(letra)}px`;
      await page.viewport(360, 1600);
      try {
        await render(
          <GrupoDeOpciones
            dato="eleccion-de-opcion-de-venta"
            nombre="Guarnición"
            opciones={largas}
            valor={[]}
            alCambiar={() => undefined}
            varias
          />,
        );
        for (const { etiqueta } of largas) {
          const texto = page.getByText(etiqueta, { exact: true }).element();
          const casilla = texto.closest("label")?.querySelector("input") as HTMLInputElement;
          const t = texto.getBoundingClientRect();
          const c = casilla.getBoundingClientRect();
          expect(t.left, etiqueta).toBeGreaterThanOrEqual(c.right);
          expect(t.top, etiqueta).toBeLessThan(c.bottom);
        }
        const nota = page.getByText("$ 9.259.258,89").element();
        expect(nota.getBoundingClientRect().right).toBeLessThanOrEqual(window.innerWidth);
        const rango = document.createRange();
        rango.selectNodeContents(nota);
        expect(new Set([...rango.getClientRects()].map((r) => Math.round(r.top))).size).toBe(1);
      } finally {
        document.documentElement.style.fontSize = "";
        document.documentElement.style.removeProperty("--tipo-familia-cuerpo");
        await page.viewport(390, 844);
      }
    },
  );

  it("en 360 con letra de 28: el nombre no se achica letra por letra (el importe baja de renglón) y un email largo no corre la pantalla", async () => {
    await page.viewport(360, 800);
    document.documentElement.style.fontSize = "28px";
    try {
      await render(
        <GrupoDeOpciones
          dato="eleccion-de-opcion-de-venta"
          nombre="Leche"
          opciones={[
            { id: "a", etiqueta: "Leche de almendras", nota: "+ $ 1.600,00" },
            { id: "b", etiqueta: "a.largo.de.verdad.para.probar@ejemplo.test" },
          ]}
          valor={[]}
          alCambiar={() => undefined}
          varias={false}
        />,
      );
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(360);
      const nombre = page.getByText("Leche de almendras").element().getBoundingClientRect();
      // Ocho letras de referencia entran: lo que se cortaba quedaba en 27 px de ancho y 588 de alto.
      expect(nombre.width).toBeGreaterThanOrEqual(150);
      expect(nombre.height).toBeLessThan(nombre.width);
      const email = page
        .getByText(/ejemplo\.test/)
        .element()
        .getBoundingClientRect();
      expect(email.right).toBeLessThanOrEqual(360);
      expect(email.width).toBeGreaterThanOrEqual(150);
    } finally {
      document.documentElement.style.fontSize = "";
      await page.viewport(390, 844);
    }
  });
});
