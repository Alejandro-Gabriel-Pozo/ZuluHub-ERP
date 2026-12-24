import { afterEach, describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import "../../pruebas/ayudas";
import { Boton } from "../../componentes/Boton.cliente";
import estilos from "./Cobrar.module.css";

/** Las salidas del resultado del cobro en Chromium: un «Anular» con motivo no aplasta ni tapa «Imprimir ticket». */
const MOTIVO =
  "No tenés permiso para hacer esto. Pedíselo a alguien con el permiso «Devolver ventas».";
const LETRAS = ["system-ui", '"DejaVu Sans", Verdana, sans-serif'];

afterEach(() => {
  document.documentElement.style.removeProperty("--tipo-familia-cuerpo");
});

describe.each([360, 390, 1280])("las salidas del resultado del cobro (%i px)", (ancho) => {
  it.each(LETRAS)("con letra %s, «Imprimir ticket» y «Anular» no se superponen", async (letra) => {
    document.documentElement.style.setProperty("--tipo-familia-cuerpo", letra);
    await page.viewport(ancho, 844);
    await render(
      <div style={{ padding: 16 }}>
        <div className={estilos["salidas"]}>
          <Boton variante="secundaria" ancho="completo">
            Imprimir ticket
          </Boton>
          <div className={estilos["excepcion"]}>
            <Boton variante="peligro" deshabilitado motivo={MOTIVO}>
              Anular
            </Boton>
          </div>
          <Boton ancho="completo">Nueva venta</Boton>
        </div>
      </div>,
    );
    const caja = (nombre: string) =>
      page.getByRole("button", { name: nombre }).element().getBoundingClientRect();
    const imprimir = caja("Imprimir ticket");
    const anular = page.getByRole("button", { name: "Anular" }).element().parentElement;
    const otra = anular?.getBoundingClientRect() ?? imprimir;
    // En cualquier disposición (lado a lado o en renglones distintos), los dos rectángulos no se cruzan.
    const separados =
      otra.left >= imprimir.right ||
      imprimir.left >= otra.right ||
      otra.top >= imprimir.bottom ||
      imprimir.top >= otra.bottom;
    expect(separados).toBe(true);
    const boton = page.getByRole("button", { name: "Imprimir ticket" }).element();
    expect(boton.scrollWidth).toBeLessThanOrEqual(boton.clientWidth);
  });
});
