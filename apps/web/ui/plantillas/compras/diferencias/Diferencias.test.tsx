import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { violacionesDeAccesibilidad } from "../../../pruebas/ayudas";
import { FormularioDeVincularDocumento } from "./FormularioDeVincularDocumento.cliente";
import type { ResultadoDeResolver } from "./HojaDeResolverDiferencia.cliente";

/** «Vincular documento» en Chromium: sin elegir no se envía; lo que viaja es la clave del formulario y lo elegido (nunca un importe); un doble toque es UN envío y un reintento manda la MISMA clave. */
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const GENERICO = {
  codigo: "COMPRAS_ACCION_NO_PERMITIDA",
  clave: "compras.error.sin_permiso",
  presentacion: "AVISO",
} as const;

describe("«Vincular documento»", () => {
  it("manda la clave y lo elegido; doble toque es un envío y el reintento repite la clave", async () => {
    const enviados: Record<string, string>[] = [];
    let soltar: () => void = () => undefined;
    const accion = vi.fn((_previo: ResultadoDeResolver, datos: FormData) => {
      enviados.push(Object.fromEntries(datos.entries()) as Record<string, string>);
      return new Promise<ResultadoDeResolver>((resolver) => {
        soltar = () => {
          resolver({ estado: "ERROR", error: GENERICO });
        };
      });
    });
    await render(
      <FormularioDeVincularDocumento
        accion={accion}
        opciones={[{ valor: "comprobante:n1", etiqueta: "Nota 1" }]}
        textos={{ vincular: "Vincular documento", sinElegir: "Sin elegir" }}
      />,
    );
    const boton = page.getByRole("button", { name: "Vincular documento" });
    await userEvent.click(boton);
    expect(accion).not.toHaveBeenCalled();
    await userEvent.selectOptions(page.getByLabelText("Vincular documento"), "comprobante:n1");
    expect(await violacionesDeAccesibilidad()).toEqual([]);
    await userEvent.dblClick(boton);
    expect(accion).toHaveBeenCalledTimes(1);
    soltar();
    await expect.element(page.getByRole("alert")).toBeVisible();
    await userEvent.click(boton);
    soltar();
    expect(enviados).toHaveLength(2);
    expect(enviados[0]).toEqual({ clave: enviados[1]?.["clave"], documento: "comprobante:n1" });
    expect(enviados[0]?.["clave"]).toMatch(/^[0-9a-f-]{36}$/);
  });
});
