import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { cdp, page } from "vitest/browser";
import { violacionesDeAccesibilidad } from "../../../pruebas/ayudas";
import { HojaDeAnularCompra } from "./HojaDeAnularCompra.cliente";
import type { ResultadoDeAnular } from "./resultado-de-correccion";

/** «Anular» una compra cuya mercadería ya se usó: primero avisa que el stock queda en negativo y recién el segundo «Anular» confirma (DEC-COM-286). */
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

type Accion = (previo: ResultadoDeAnular, datos: FormData) => Promise<ResultadoDeAnular>;
const textos = {
  anular: "Anular",
  motivo: "Motivo",
  cancelar: "Cancelar",
  cerrar: "Cerrar",
  corregir: "Corregir",
};

describe("anular una compra ya consumida", () => {
  it("el primer envío no confirma; con el aviso a la vista, el siguiente sí", async () => {
    const accion = vi.fn<Accion>(() =>
      Promise.resolve({
        estado: "ERROR",
        consumida: true,
        error: {
          codigo: "STOCK_CONTROL_AVISA",
          clave: "stock.error.control_avisa",
          presentacion: "AVISO",
        },
      }),
    );
    await render(<HojaDeAnularCompra accion={accion} corregirLaPrimera={null} textos={textos} />);
    await page.getByRole("button", { name: "Anular" }).click();
    const hoja = page.getByRole("dialog");
    await hoja.getByRole("textbox", { name: "Motivo" }).fill("Se cargó mal");
    await hoja.getByRole("button", { name: "Anular" }).click();
    await expect.element(page.getByText("Va a quedar en negativo. ¿Confirmás?")).toBeVisible();
    expect((accion.mock.calls[0]?.[1] as FormData).get("confirmaStockNegativo")).toBeNull();
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
    // Dentro del medio segundo no cuenta nada: ni «Anular» ni «Cancelar» (la hoja sigue abierta con el aviso).
    await new Promise((r) => setTimeout(r, 300));
    (hoja.getByRole("button", { name: "Anular" }).element() as HTMLButtonElement).click();
    (hoja.getByRole("button", { name: "Cancelar" }).element() as HTMLButtonElement).click();
    await expect.element(page.getByText("Va a quedar en negativo. ¿Confirmás?")).toBeVisible();
    expect(accion).toHaveBeenCalledTimes(1);
    await new Promise((r) => setTimeout(r, 300));
    await hoja.getByRole("button", { name: "Anular" }).click();
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(2));
    expect((accion.mock.calls[1]?.[1] as FormData).get("confirmaStockNegativo")).toBe("si");
  });

  it("cerrar la hoja olvida el aviso: al reabrirla el primer «Anular» vuelve a avisar, no confirma", async () => {
    const accion = vi.fn<Accion>(() =>
      Promise.resolve({
        estado: "ERROR",
        consumida: true,
        error: {
          codigo: "STOCK_CONTROL_AVISA",
          clave: "stock.error.control_avisa",
          presentacion: "AVISO",
        },
      }),
    );
    await render(<HojaDeAnularCompra accion={accion} corregirLaPrimera={null} textos={textos} />);
    const abrirYAnular = async () => {
      await page.getByRole("button", { name: "Anular" }).click();
      const hoja = page.getByRole("dialog");
      await hoja.getByRole("textbox", { name: "Motivo" }).fill("Se cargó mal");
      await hoja.getByRole("button", { name: "Anular" }).click();
      await expect.element(page.getByText("Va a quedar en negativo. ¿Confirmás?")).toBeVisible();
    };
    await abrirYAnular();
    await new Promise((r) => setTimeout(r, 550));
    await page.getByRole("dialog").getByRole("button", { name: "Cancelar" }).click();
    await abrirYAnular();
    expect(accion).toHaveBeenCalledTimes(2);
    expect((accion.mock.calls[1]?.[1] as FormData).get("confirmaStockNegativo")).toBeNull();
  });

  it("un Enter sostenido sobre «Anular» manda un solo envío: avisa y no confirma, aunque siga apretado más que la espera", async () => {
    const accion = vi.fn<Accion>(() =>
      Promise.resolve({
        estado: "ERROR",
        consumida: true,
        error: {
          codigo: "STOCK_CONTROL_AVISA",
          clave: "stock.error.control_avisa",
          presentacion: "AVISO",
        },
      }),
    );
    await render(<HojaDeAnularCompra accion={accion} corregirLaPrimera={null} textos={textos} />);
    await page.getByRole("button", { name: "Anular" }).click();
    const hoja = page.getByRole("dialog");
    await hoja.getByRole("textbox", { name: "Motivo" }).fill("Se cargó mal");
    (hoja.getByRole("button", { name: "Anular" }).element() as HTMLButtonElement).focus();
    // La tecla apretada como la manda el navegador: el primer «bajar» y después las repeticiones (`autoRepeat`), 1,2 s en total.
    const repeticiones: boolean[] = [];
    const anotar = (e: KeyboardEvent) => repeticiones.push(e.repeat);
    document.addEventListener("keydown", anotar, true);
    const tecla = (type: "keyDown" | "keyUp", autoRepeat: boolean) =>
      (cdp() as unknown as { send: (m: string, p: object) => Promise<unknown> }).send(
        "Input.dispatchKeyEvent",
        { type, autoRepeat, key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r" },
      );
    for (let i = 0; i < 12; i += 1) {
      await tecla("keyDown", i > 0);
      await new Promise((r) => setTimeout(r, 100));
    }
    await tecla("keyUp", false);
    document.removeEventListener("keydown", anotar, true);
    expect(repeticiones.slice(1).every(Boolean)).toBe(true);
    await expect.element(page.getByText("Va a quedar en negativo. ¿Confirmás?")).toBeVisible();
    expect(accion).toHaveBeenCalledTimes(1);
  });
});
