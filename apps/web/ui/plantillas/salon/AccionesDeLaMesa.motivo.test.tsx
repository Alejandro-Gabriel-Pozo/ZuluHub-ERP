import { afterEach, describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import "../../pruebas/ayudas";
import { Boton } from "../../componentes/Boton.cliente";
import estilos from "./PantallaDeLaMesa.module.css";

/** Las acciones de la mesa en Chromium: el motivo junto a «Cobrar» no manda «Cambiar de mesa» al renglón de abajo. */
afterEach(() => {
  document.documentElement.style.removeProperty("--tipo-familia-cuerpo");
});

describe("«Cobrar» con motivo en las acciones de la mesa", () => {
  it.each(["system-ui", '"DejaVu Sans", Verdana, sans-serif'])(
    "a 390 px con letra %s comparte el renglón con «Cambiar de mesa»",
    async (letra) => {
      document.documentElement.style.setProperty("--tipo-familia-cuerpo", letra);
      await page.viewport(390, 844);
      await render(
        <div style={{ padding: 16 }}>
          <div className={estilos["acciones"]}>
            <Boton
              deshabilitado
              motivo="Hay productos sin enviar. Envialos o sacalos para poder cobrar."
            >
              Cobrar
            </Boton>
            <Boton variante="secundaria">Cambiar de mesa</Boton>
          </div>
        </div>,
      );
      const arriba = (nombre: string) =>
        page.getByRole("button", { name: nombre }).element().getBoundingClientRect().top;
      expect(arriba("Cambiar de mesa")).toBe(arriba("Cobrar"));
    },
  );
});
