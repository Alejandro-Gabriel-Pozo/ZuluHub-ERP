import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { tocar, violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { Liquidar } from "./Liquidar.cliente";
import { textosDeAgencias } from "./textos-de-agencias";

/**
 * «Liquidar» en un navegador real. Previene: anotar un importe viejo sin darse cuenta al cambiar lo tildado, que las filas no sumen el total, mandar dos veces con doble toque y liquidar un importe
 * distinto sin motivo.
 */
const HABITACIONES = ["a", "b", "c"].map((id, i) => ({
  estadiaId: id,
  titular: `Huésped ${id.toUpperCase()}`,
  entrada: "2026-12-20",
  salida: `2026-12-2${3 + i}`,
  base: "33.33",
  porcentaje: "10.00",
  comision: "3.33",
  conPrecio: true,
  sePuedeCargar: false,
}));
const textos = textosDeAgencias();
const total = () => page.getByRole("status");
const acordada = () => page.getByRole("textbox", { name: textos.acordada });
const boton = () => page.getByRole("button", { name: textos.liquidar });
const ninguna: AccionDeFormulario = () => Promise.resolve({ error: null });
const todas = () => page.getByRole("checkbox", { name: textos.todas });

describe("Liquidar", () => {
  it("las filas suman el total, lo acordado acompaña al cálculo y sin violaciones de accesibilidad", async () => {
    await render(<Liquidar habitaciones={HABITACIONES} accion={ninguna} textos={textos} />);
    // Nace sin nada tildado: no hay qué liquidar hasta que se elija.
    await expect.element(boton()).toBeDisabled();
    await expect.element(total()).toHaveTextContent(`${textos.calculada} (0): $ 0,00`);
    await todas().click();
    // 9,999 exacto: 10,00 con el centavo repartido (3,34 + 3,33 + 3,33).
    await expect.element(total()).toHaveTextContent(`${textos.calculada} (3): $ 10,00`);
    await expect.element(page.getByText(`${textos.comision}: $ 3,34`)).toBeVisible();
    await expect.element(acordada()).toHaveValue("10,00");
    await page.getByRole("checkbox", { name: /Huésped C/ }).click();
    await expect.element(total()).toHaveTextContent(`${textos.calculada} (2): $ 6,67`);
    await expect.element(acordada()).toHaveValue("6,67");
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
  });

  it("lo escrito se conserva al tildar, pide motivo y viaja una sola vez con doble toque", async () => {
    let liberar: () => void = () => undefined;
    const accion = vi.fn<AccionDeFormulario>(async () => {
      await new Promise<void>((r) => {
        liberar = r;
      });
      return { error: null };
    });
    await render(<Liquidar habitaciones={HABITACIONES} accion={accion} textos={textos} />);
    await todas().click();
    await userEvent.fill(acordada(), "8");
    await page.getByRole("checkbox", { name: /Huésped C/ }).click();
    await expect.element(acordada()).toHaveValue("8,00");
    await expect.element(boton()).toBeDisabled();
    await userEvent.fill(
      page.getByRole("textbox", { name: textos.motivo }),
      "Acordado por teléfono",
    );
    tocar(boton());
    await expect.element(boton()).toHaveAttribute("aria-busy", "true");
    tocar(boton());
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    liberar();
    const datos = accion.mock.calls[0]?.[1] as FormData;
    expect(datos.getAll("estadiaIds")).toEqual(["a", "b"]);
    expect([datos.get("calculadoVisto"), datos.get("importe"), datos.get("motivo")]).toEqual([
      "6.67",
      "8.00",
      "Acordado por teléfono",
    ]);
  });

  it("con más de 200 dice cuántas quedan afuera y sin ninguna no ofrece liquidar", async () => {
    const muchas = Array.from({ length: 203 }, (_, i) => ({
      ...HABITACIONES[0]!,
      estadiaId: `h${i}`,
      titular: `H${i}`,
    }));
    const pantalla = await render(
      <Liquidar habitaciones={muchas} accion={ninguna} textos={textos} />,
    );
    await todas().click();
    await expect.element(page.getByText(`${textos.quedanAfuera}: 3`)).toBeVisible();
    await expect.element(total()).toHaveTextContent(`${textos.calculada} (200): $ 666,60`);
    // Con más de las que entran, «Todas» se ve tildada y el segundo toque las saca todas.
    await expect.element(todas()).toBeChecked();
    await expect.element(page.getByRole("checkbox", { name: /H202 / })).toBeChecked();
    await todas().click();
    await expect.element(total()).toHaveTextContent(`${textos.calculada} (0): $ 0,00`);
    await pantalla.rerender(<Liquidar habitaciones={[]} accion={ninguna} textos={textos} />);
    await expect.element(page.getByText(textos.nada)).toBeVisible();
  });

  it("una habitación sin precio se ve, no se puede elegir y «Todas» no la toma", async () => {
    const con = [
      HABITACIONES[0]!,
      { ...HABITACIONES[1]!, conPrecio: false, sePuedeCargar: true },
      { ...HABITACIONES[2]!, conPrecio: false },
    ];
    await render(<Liquidar habitaciones={con} accion={ninguna} textos={textos} />);
    await expect.element(page.getByRole("checkbox", { name: /Huésped B/ })).toBeDisabled();
    await expect.element(page.getByText(textos.sinPrecio)).toBeVisible();
    await expect.element(page.getByText(textos.sinPrecioCerrada)).toBeVisible();
    await todas().click();
    await expect.element(total()).toHaveTextContent(`${textos.calculada} (1): $ 3,33`);
  });

  it("si una elegida desaparece de la lista, lo escrito y el motivo no se reusan", async () => {
    const pantalla = await render(
      <Liquidar habitaciones={HABITACIONES} accion={ninguna} textos={textos} />,
    );
    await todas().click();
    await userEvent.fill(acordada(), "8");
    await pantalla.rerender(
      <Liquidar habitaciones={HABITACIONES.slice(1)} accion={ninguna} textos={textos} />,
    );
    await expect.element(total()).toHaveTextContent(`${textos.calculada} (2): $ 6,67`);
    await expect.element(acordada()).toHaveValue("6,67");
  });
});
