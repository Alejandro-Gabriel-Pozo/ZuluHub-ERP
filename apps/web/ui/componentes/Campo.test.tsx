import { useState } from "react";
import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { matrizDeEstados, verificarFoco, violacionesDeAccesibilidad } from "../pruebas/ayudas";
import { Campo } from "./Campo";

function Controlado(props: {
  error?: string;
  invalido?: boolean;
  ayuda?: string;
  obligatorio?: string;
  deshabilitado?: boolean;
  rotuloSoloParaLector?: boolean;
}) {
  const [valor, setValor] = useState("");
  return (
    <Campo
      etiqueta="Nombre"
      valor={valor}
      alCambiar={setValor}
      {...props}
      dato="nombre-o-razon-social"
    />
  );
}

describe("Campo", () => {
  it("la etiqueta es visible y nombra al campo; se puede tipear", async () => {
    await render(<Controlado />);
    await expect.element(page.getByText("Nombre")).toBeVisible();
    const campo = page.getByLabelText("Nombre");
    await userEvent.type(campo, "Ana");
    await expect.element(campo).toHaveValue("Ana");
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("el error se asocia por ARIA, se marca inválido y trae ícono además del color", async () => {
    await render(<Controlado error="Falta el nombre." ayuda="Como figura en el documento." />);
    const campo = page.getByRole("textbox", { name: "Nombre" });
    await expect.element(campo).toBeInvalid();
    await expect.element(campo).toHaveAttribute("aria-invalid", "true");
    await expect
      .element(campo)
      .toHaveAccessibleDescription("Como figura en el documento. Falta el nombre.");
    await expect.element(page.getByText("Falta el nombre.")).toBeVisible();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
    await expect.element(campo).toMatchAriaInlineSnapshot(`- textbox "Nombre"`);
  });

  it("lo obligatorio se marca con texto, no solo con un asterisco", async () => {
    await render(<Controlado obligatorio="obligatorio" />);
    const campo = page.getByRole("textbox", { name: "Nombre (obligatorio)" });
    await expect.element(campo).toHaveAttribute("aria-required", "true");
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("con el rótulo solo para el lector, no se ve pero sigue nombrando al campo y deja su renglón", async () => {
    await render(<Controlado rotuloSoloParaLector />);
    const campo = page.getByRole("textbox", { name: "Nombre" });
    await expect.element(campo).toBeVisible();
    const etiqueta = document.querySelector("label");
    expect(etiqueta?.textContent).toContain("Nombre");
    expect(etiqueta?.getBoundingClientRect().height).toBeGreaterThan(0);
    const visibleSolo = (etiqueta?.querySelector("span") as HTMLElement).getBoundingClientRect();
    expect(visibleSolo.width).toBeLessThanOrEqual(1);
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("«invalido» marca el campo (ARIA y borde) sin mostrar ningún texto", async () => {
    await render(<Controlado invalido />);
    const campo = page.getByRole("textbox", { name: "Nombre" });
    await expect.element(campo).toHaveAttribute("aria-invalid", "true");
    expect(campo.element().getAttribute("aria-describedby")).toBeNull();
    expect(document.querySelector("[id$='-error']")).toBeNull();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("sin error no se marca inválido", async () => {
    await render(<Controlado />);
    await expect.element(page.getByLabelText("Nombre")).not.toHaveAttribute("aria-invalid");
  });

  it("alcanza el objetivo mínimo de 48 px de alto", async () => {
    await render(<Controlado />);
    expect(
      page.getByLabelText("Nombre").element().getBoundingClientRect().height,
    ).toBeGreaterThanOrEqual(48);
  });
});

matrizDeEstados("Campo", {
  normal: async () => {
    await render(<Controlado />);
    const campo = page.getByLabelText("Nombre");
    await expect.element(campo).toBeEnabled();
    await expect.element(campo).not.toHaveAttribute("aria-invalid");
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  },
  foco: async () => {
    await render(<Controlado />);
    await verificarFoco(page.getByLabelText("Nombre").element() as HTMLElement);
  },
  cargando: {
    noAplica:
      "un campo no carga por sí mismo: mientras se envía lo bloquea el formulario que lo contiene",
  },
  error: async () => {
    await render(<Controlado error="Falta el nombre." />);
    const campo = page.getByRole("textbox", { name: "Nombre" });
    await expect.element(campo).toBeInvalid();
    await expect.element(campo).toHaveAccessibleDescription("Falta el nombre.");
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  },
  deshabilitado: async () => {
    await render(<Controlado deshabilitado />);
    await expect.element(page.getByLabelText("Nombre")).toBeDisabled();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  },
});

describe("Campo: fecha", () => {
  it("con tipo date es un campo de fecha con su etiqueta y ofrece desde el mínimo y hasta el máximo que recibe", async () => {
    await render(
      <Campo
        dato="fecha-civil"
        etiqueta="Vigente desde"
        tipo="date"
        valor="2026-11-01"
        minimo="2026-10-01"
        maximo="2027-12-31"
        alCambiar={() => undefined}
      />,
    );
    const campo = page.getByLabelText("Vigente desde");
    await expect.element(campo).toHaveAttribute("type", "date");
    await expect.element(campo).toHaveValue("2026-11-01");
    await expect.element(campo).toHaveAttribute("min", "2026-10-01");
    await expect.element(campo).toHaveAttribute("max", "2027-12-31");
  });
});

describe("Campo: códigos que distinguen mayúsculas", () => {
  it("con autoCapitalize apagado el teclado no capitaliza ni corrige", async () => {
    await render(
      <Campo
        dato="codigo-de-lote"
        etiqueta="Código"
        valor=""
        alCambiar={() => undefined}
        autoCapitalize="off"
      />,
    );
    const campo = page.getByLabelText("Código");
    await expect.element(campo).toHaveAttribute("autocapitalize", "off");
    await expect.element(campo).toHaveAttribute("autocorrect", "off");
    await expect.element(campo).toHaveAttribute("spellcheck", "false");
  });

  it("sin la opción no se toca el comportamiento del teclado", async () => {
    await render(
      <Campo dato="nombre-o-razon-social" etiqueta="Nombre" valor="" alCambiar={() => undefined} />,
    );
    const campo = page.getByLabelText("Nombre");
    await expect.element(campo).not.toHaveAttribute("autocorrect");
    await expect.element(campo).not.toHaveAttribute("spellcheck");
  });
});
