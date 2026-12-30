import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import type { Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import { GruposDeLaCuenta } from "./GruposDeLaCuenta.cliente";
import type { TextosDeLaMesa } from "./modelo-de-la-mesa";
import { textosDeLaMesa } from "./modelo-de-la-mesa";
import type { GrupoArmado } from "./modelo-de-platos";

const GRUPOS: readonly GrupoArmado[] = [
  {
    comanda: "PARA_ENVIAR",
    titulo: "Para enviar",
    platos: [
      {
        id: "a",
        nombre: "Milanesa a la napolitana con papas fritas y huevo",
        nota: "",
        notaDeCocina: null,
        importe: "$ 100,00",
        cantidad: "1",
        salida: "AHORA",
        quitable: true,
        envioId: null,
        compartida: false,
        preguntarQuePaso: false,
      },
    ],
  },
];

/** El servidor de mentira: pide el motivo si no viene (la cuenta ya se mostró). */
const servidor = () =>
  vi.fn((pedido: unknown): Promise<Respuesta<unknown>> => {
    const conMotivo = typeof pedido === "object" && pedido !== null && "motivo" in pedido;
    return Promise.resolve({
      ok: true,
      dato: conMotivo
        ? { yaEstabaQuitada: false }
        : { yaEstabaQuitada: false, faltaElMotivo: true },
    });
  });

const armar = (textos: TextosDeLaMesa = textosDeLaMesa()) => {
  const quitar = servidor();
  const recargar = vi.fn();
  const elemento = (
    <GruposDeLaCuenta
      cuentaId="c1"
      grupos={GRUPOS}
      textos={textos}
      ocupado={false}
      error={null}
      largoMaximoDelMotivo={30}
      puedeEnviar={false}
      acciones={{ quitar, cambiarSalida: vi.fn(), cambiarNota: vi.fn() }}
      cocina={{ enviar: vi.fn(), pedirQueSalga: vi.fn() }}
      ejecutar={async (accion, pedido, alTerminar) => {
        const respuesta = await accion(pedido);
        if (respuesta.ok) alTerminar(respuesta.dato);
      }}
      recargar={recargar}
    />
  );
  return { quitar, recargar, elemento };
};

const hoja = () => page.getByRole("dialog");
const enLaHoja = (nombre: string) => hoja().getByRole("button", { name: nombre, exact: true });

describe("«Quitar» con la cuenta ya mostrada (DEC-SAL-028)", () => {
  it("pide el motivo, no deja quitar sin escribirlo y quita con él", async () => {
    const { quitar, recargar, elemento } = armar();
    await render(elemento);
    await userEvent.click(page.getByRole("button", { name: "Quitar", exact: true }));
    await expect.element(hoja()).toBeVisible();
    expect(recargar).not.toHaveBeenCalled();
    await expect.element(enLaHoja("Quitar")).toBeDisabled();
    await userEvent.fill(hoja().getByRole("textbox", { name: "Motivo" }), "  Se arrepintió  ");
    await userEvent.click(enLaHoja("Quitar"));
    await vi.waitFor(() => {
      expect(recargar).toHaveBeenCalledTimes(1);
    });
    expect(quitar).toHaveBeenLastCalledWith({
      cuentaId: "c1",
      lineaId: "a",
      motivo: "Se arrepintió",
    });
    await expect.element(hoja()).not.toBeInTheDocument();
  });

  it("el motivo no pasa del largo que dice su dato", async () => {
    await render(armar().elemento);
    await userEvent.click(page.getByRole("button", { name: "Quitar", exact: true }));
    const motivo = hoja().getByRole("textbox", { name: "Motivo" });
    await userEvent.fill(motivo, "y".repeat(50));
    await expect.element(motivo).toHaveValue("y".repeat(30));
  });

  it("«Cancelar» cierra sin quitar nada", async () => {
    const { quitar, recargar, elemento } = armar();
    await render(elemento);
    await userEvent.click(page.getByRole("button", { name: "Quitar", exact: true }));
    await userEvent.click(enLaHoja("Cancelar"));
    await expect.element(hoja()).not.toBeInTheDocument();
    expect(quitar).toHaveBeenCalledTimes(1);
    expect(recargar).not.toHaveBeenCalled();
  });

  it.each([16, 24, 28])(
    "a 360 px con DejaVu y letra de %i px la hoja entra sin desborde",
    async (letra) => {
      document.documentElement.style.setProperty("--tipo-familia-cuerpo", '"DejaVu Sans"');
      await page.viewport(360, 2400);
      document.documentElement.style.fontSize = `${String(letra)}px`;
      try {
        await render(armar().elemento);
        await userEvent.click(page.getByRole("button", { name: "Quitar", exact: true }));
        await expect.element(hoja()).toBeVisible();
        const cuadro = hoja().element();
        expect(cuadro.scrollWidth).toBeLessThanOrEqual(cuadro.clientWidth);
        expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(360);
      } finally {
        document.documentElement.style.removeProperty("--tipo-familia-cuerpo");
        document.documentElement.style.fontSize = "";
        await page.viewport(414, 896);
      }
    },
  );
});
