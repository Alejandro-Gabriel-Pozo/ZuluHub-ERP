import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import {
  matrizDeEstados,
  tocar,
  verificarFoco,
  violacionesDeAccesibilidad,
} from "../pruebas/ayudas";
import { Boton } from "./Boton.cliente";

describe("Boton", () => {
  it.each(["primaria", "secundaria", "peligro"] as const)(
    "la variante %s no tiene violaciones de accesibilidad (contraste incluido)",
    async (variante) => {
      await render(<Boton variante={variante}>Cobrar $ 12.345,00</Boton>);
      expect(await violacionesDeAccesibilidad()).toEqual([]);
    },
  );

  it("deshabilitado con motivo: el motivo se ve, describe al botón y no se puede tocar", async () => {
    const alTocar = vi.fn();
    await render(
      <Boton deshabilitado motivo="No se puede enviar sin conexión." alTocar={alTocar}>
        Cobrar
      </Boton>,
    );
    const boton = page.getByRole("button", { name: "Cobrar" });
    await expect.element(boton).toBeDisabled();
    await expect.element(boton).toHaveAccessibleDescription("No se puede enviar sin conexión.");
    await expect.element(page.getByText("No se puede enviar sin conexión.")).toBeVisible();
    expect(alTocar).not.toHaveBeenCalled();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("un motivo escrito una vez describe a los dos botones: el que lo escribe y el que lo señala", async () => {
    await render(
      <>
        <Boton deshabilitado motivo="Pedí el permiso." idDelMotivo="por-que">
          Devolver
        </Boton>
        <Boton deshabilitado descritoPor="por-que">
          Anular
        </Boton>
      </>,
    );
    for (const nombre of ["Devolver", "Anular"])
      await expect
        .element(page.getByRole("button", { name: nombre }))
        .toHaveAccessibleDescription("Pedí el permiso.");
    expect(page.getByText("Pedí el permiso.").elements()).toHaveLength(1);
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("presionado: se anuncia como botón de dos estados (aria-pressed) y sin él no lo es", async () => {
    const { rerender } = await render(<Boton presionado>✓ Reconocer</Boton>);
    const boton = page.getByRole("button", { name: "✓ Reconocer" });
    await expect.element(boton).toHaveAttribute("aria-pressed", "true");
    expect(await violacionesDeAccesibilidad()).toEqual([]);
    await rerender(<Boton presionado={false}>Reconocer</Boton>);
    await expect
      .element(page.getByRole("button", { name: "Reconocer" }))
      .toHaveAttribute("aria-pressed", "false");
    await rerender(<Boton>Cobrar</Boton>);
    expect(
      page.getByRole("button", { name: "Cobrar" }).element().hasAttribute("aria-pressed"),
    ).toBe(false);
  });

  it("enviando: dice el texto de envío, se anuncia ocupado, conserva el foco y no repite el toque", async () => {
    const alTocar = vi.fn();
    const { rerender } = await render(
      <Boton alTocar={alTocar} textoEnviando="Enviando…">
        Cobrar
      </Boton>,
    );
    const boton = page.getByRole("button", { name: "Cobrar" });
    await userEvent.click(boton);
    expect(alTocar).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(boton.element());

    await rerender(
      <Boton alTocar={alTocar} enviando textoEnviando="Enviando…">
        Cobrar
      </Boton>,
    );
    const enviando = page.getByRole("button", { name: "Enviando…" });
    await expect.element(enviando).toHaveAttribute("aria-busy", "true");
    await expect.element(enviando).toHaveAttribute("aria-disabled", "true");
    // No es `disabled`: un botón deshabilitado pierde el foco y el lector deja de anunciarlo.
    expect(enviando.element().hasAttribute("disabled")).toBe(false);
    expect(document.activeElement).toBe(enviando.element());
    // Playwright no actúa sobre lo `aria-disabled`; el click del DOM es el de un dedo que llega tarde.
    tocar(enviando);
    expect(alTocar).toHaveBeenCalledTimes(1);
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("el toque por teclado funciona (Enter y espacio)", async () => {
    const alTocar = vi.fn();
    await render(<Boton alTocar={alTocar}>Aceptar</Boton>);
    page.getByRole("button", { name: "Aceptar" }).element().focus();
    await userEvent.keyboard("{Enter}");
    await userEvent.keyboard(" ");
    expect(alTocar).toHaveBeenCalledTimes(2);
  });

  it("el área táctil de operación llega al mínimo de 48 px", async () => {
    await render(<Boton>OK</Boton>);
    const caja = page.getByRole("button", { name: "OK" }).element().getBoundingClientRect();
    expect(caja.height).toBeGreaterThanOrEqual(48);
    expect(caja.width).toBeGreaterThanOrEqual(48);
  });

  it("aria snapshot", async () => {
    await render(<Boton motivo="Porque sí">Cobrar</Boton>);
    await expect.element(page.getByRole("button")).toMatchAriaInlineSnapshot(`- button "Cobrar"`);
  });
});

matrizDeEstados("Boton", {
  normal: async () => {
    await render(<Boton>Cobrar</Boton>);
    const boton = page.getByRole("button", { name: "Cobrar" });
    await expect.element(boton).toBeEnabled();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  },
  foco: async () => {
    await render(<Boton>Cobrar</Boton>);
    await verificarFoco(page.getByRole("button", { name: "Cobrar" }).element() as HTMLElement);
  },
  cargando: async () => {
    await render(
      <Boton enviando textoEnviando="Enviando…">
        Cobrar
      </Boton>,
    );
    const boton = page.getByRole("button", { name: "Enviando…" });
    await expect.element(boton).toHaveAttribute("aria-busy", "true");
    await expect.element(boton).toHaveAttribute("aria-disabled", "true");
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  },
  error: {
    noAplica:
      "un botón no tiene error propio: lo muestra el aviso o el campo del formulario que lo contiene",
  },
  deshabilitado: async () => {
    await render(
      <Boton deshabilitado motivo="Falta elegir el medio de pago.">
        Cobrar
      </Boton>,
    );
    const boton = page.getByRole("button", { name: "Cobrar" });
    await expect.element(boton).toBeDisabled();
    await expect.element(page.getByText("Falta elegir el medio de pago.")).toBeVisible();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  },
});

describe("Boton con ícono y texto", () => {
  it("deja aire entre las partes, y no separa un texto armado de varios trozos", async () => {
    const importe = "$ 1,00";
    await render(
      <>
        <Boton>
          <svg width="16" height="16" aria-hidden="true" />
          Salir
        </Boton>
        <Boton>Cobrar {importe}</Boton>
      </>,
    );
    const [conIcono, deTexto] = [...document.querySelectorAll("button")] as HTMLElement[];
    expect(getComputedStyle(conIcono as HTMLElement).columnGap).toBe("8px");
    expect(deTexto?.textContent).toBe("Cobrar $ 1,00");
  });
});
