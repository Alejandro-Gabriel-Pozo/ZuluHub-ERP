import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import {
  CODIGOS_PUBLICOS,
  errorDeCodigo,
  type ErrorPublico,
} from "../../../../src/capacidades/experiencia/respuesta";
import { violacionesDeAccesibilidad } from "../pruebas/ayudas";
import { ErrorDelDetalle } from "./ErrorDelDetalle";

/** El error del detalle muestra el texto del catálogo con los parámetros que el servidor mandó (la fecha desde la que rigen los datos fiscales), sin dejar el marcador a la vista. */
describe("ErrorDelDetalle", () => {
  it("la fecha anterior a los datos fiscales se ve con la fecha del servidor", async () => {
    // `errorDeCodigo` cierra con el genérico un código que exige parámetros: el error con su fecha es el que arma el traductor (`clasificarError`), acá escrito a mano con la misma forma.
    const codigo = "COMPRAS_FECHA_ANTERIOR_A_LOS_DATOS_FISCALES";
    const error: ErrorPublico = {
      codigo,
      clave: CODIGOS_PUBLICOS[codigo].clave,
      presentacion: CODIGOS_PUBLICOS[codigo].presentacion,
      parametros: { fecha: "01/03/2026" },
    };
    const { container } = await render(<ErrorDelDetalle error={error} />);
    await expect
      .element(
        page.getByText(
          "La fecha es anterior al 01/03/2026, desde cuando rigen los datos fiscales cargados. Cambiá la fecha o pedile a un administrador que cargue los datos de ese período.",
        ),
      )
      .toBeVisible();
    expect(container.textContent).not.toContain("{fecha}");
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("sin datos fiscales cargados se ve el texto, sin parámetros", async () => {
    await render(<ErrorDelDetalle error={errorDeCodigo("COMPRAS_DATOS_FISCALES_SIN_CARGAR")} />);
    await expect
      .element(
        page.getByText(
          "La empresa todavía no tiene datos fiscales cargados. Pedile a un administrador que los cargue.",
        ),
      )
      .toBeVisible();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });
});
