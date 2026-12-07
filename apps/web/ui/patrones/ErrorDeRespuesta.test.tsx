import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import {
  CODIGOS_PUBLICOS,
  errorDeCodigo,
  errorPublicoDe,
  type CodigoPublico,
} from "../../../../src/capacidades/experiencia/respuesta";
import { texto } from "../../../../src/capacidades/vocabulario/vocabulario";
import { violacionesDeAccesibilidad } from "../pruebas/ayudas";
import { ErrorDeRespuesta } from "./ErrorDeRespuesta";

/** Cada código público se ve con el patrón que le toca, con su texto del catálogo, y sin violaciones. */
const codigos = Object.keys(CODIGOS_PUBLICOS) as CodigoPublico[];

describe("ErrorDeRespuesta", () => {
  it.each(codigos)("%s: su texto, sin el código técnico y accesible", async (codigo) => {
    const error =
      codigo === "ERROR_INTERNO" || codigo === "NO_DISPONIBLE"
        ? { ...errorDeCodigo(codigo), referencia: "PD-ABCD-0123" }
        : errorDeCodigo(codigo);
    const { container } = await render(<ErrorDeRespuesta error={error} />);
    await expect.element(page.getByText(texto({}, error.clave))).toBeVisible();
    expect(container.textContent).not.toContain(codigo);
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("los parámetros del error completan su texto: la mesa superpuesta dice el número", async () => {
    const { container } = await render(
      <ErrorDeRespuesta
        error={errorPublicoDe({
          tipo: "PUBLICO",
          codigo: "SALON_MESA_SUPERPUESTA",
          parametros: { numero: "3" },
        })}
      />,
    );
    expect(container.textContent).toContain("Se superpone con la mesa 3");
    expect(container.textContent).not.toContain("{");
  });

  it("lo inesperado muestra la referencia; sin referencia (un fallo solo del navegador) no inventa una", async () => {
    const { rerender, container } = await render(
      <ErrorDeRespuesta
        error={{ ...errorDeCodigo("ERROR_INTERNO"), referencia: "PD-ABCD-0123" }}
      />,
    );
    await expect.element(page.getByText("Referencia: PD-ABCD-0123")).toBeVisible();
    await rerender(<ErrorDeRespuesta error={errorDeCodigo("ERROR_INTERNO")} />);
    expect(container.textContent).not.toContain("Referencia");
  });

  it("la marca cambia la redacción y el código técnico no se ve", async () => {
    await render(
      <ErrorDeRespuesta
        error={errorDeCodigo("YA_ES_MIEMBRO")}
        diccionario={{ "error.ya_es_miembro": "Ya sos del equipo." }}
      />,
    );
    await expect.element(page.getByText("Ya sos del equipo.")).toBeVisible();
    expect(document.body.textContent).not.toContain("YA_ES_MIEMBRO");
  });

  it("el estado de una empresa que no opera se explica con su texto", async () => {
    await render(
      <ErrorDeRespuesta
        error={{ ...errorDeCodigo("EMPRESA_NO_OPERA"), clave: "motivo.empresa.empresa_en_baja" }}
      />,
    );
    await expect.element(page.getByText("La empresa se está dando de baja.")).toBeVisible();
  });
});
