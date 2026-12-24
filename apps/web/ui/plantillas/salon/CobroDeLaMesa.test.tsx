import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import type { CobroPreparado } from "../cobrar/modelo-de-cobro";
import { textosDeCobrar } from "../cobrar/textos-de-cobrar";
import { textosDeDividirEnElCobro } from "../cobrar/textos-de-dividir-en-el-cobro";
import { CobroDeLaMesa } from "./CobroDeLaMesa.cliente";

/** Cobrar una mesa sin la caja lista (DEC-PAN-138): «Cobrar» queda apagado y la pantalla dice por qué y qué hacer, con los textos de la venta rápida. */
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

const nunca = () => Promise.reject(new Error("no se llama"));

async function mesa(preparado: CobroPreparado, rutaParaAbrirLaCaja: string | null) {
  await render(
    <CobroDeLaMesa
      mesaId="mesa-1"
      cuentaId="cuenta-1"
      total={{ moneda: "ARS", monto: "800.00" }}
      preparado={preparado}
      textos={textosDeCobrar()}
      textosDeDividir={textosDeDividirEnElCobro()}
      rutaParaAbrirLaCaja={rutaParaAbrirLaCaja}
      acciones={{ cobrar: nunca, anular: nunca, imprimir: nunca }}
    />,
  );
}

const cobrar = () => page.getByRole("button", { name: "Cobrar", exact: true });

describe("CobroDeLaMesa sin la caja lista", () => {
  it("sin caja abierta: «Abrí la caja para cobrar» con «Abrir caja», y «Cobrar» apagado", async () => {
    await mesa({ estado: "ABRIR_LA_CAJA" }, "/caja");
    await expect.element(page.getByText("Abrí la caja para cobrar")).toBeVisible();
    await expect
      .element(page.getByRole("link", { name: "Abrir caja" }))
      .toHaveAttribute("href", "/caja");
    await expect.element(cobrar()).toBeDisabled();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("con la caja abierta no hay aviso", async () => {
    await mesa(
      { estado: "LISTO", cajaId: "caja-1", opciones: { medios: [], marcasDeTarjeta: [] } },
      "/caja",
    );
    await expect.element(cobrar()).toBeInTheDocument();
    await expect.element(page.getByText("Abrí la caja para cobrar")).not.toBeInTheDocument();
    await expect.element(page.getByRole("link", { name: "Abrir caja" })).not.toBeInTheDocument();
  });

  it("quien no puede abrir la caja ve el aviso sin el enlace", async () => {
    await mesa({ estado: "ABRIR_LA_CAJA" }, null);
    await expect.element(page.getByText("Abrí la caja para cobrar")).toBeVisible();
    await expect.element(page.getByRole("link", { name: "Abrir caja" })).not.toBeInTheDocument();
  });

  it("sin ninguna caja creada lo dice; con el día en cierre o sin permiso, el genérico", async () => {
    await mesa({ estado: "SIN_CAJA_CREADA" }, null);
    await expect.element(page.getByText("Todavía no hay una caja en esta sucursal.")).toBeVisible();
    await mesa({ estado: "NO_PERMITIDO", jornadaAbierta: false }, null);
    await expect.element(page.getByText("Esta acción no está permitida")).toBeVisible();
    await expect.element(cobrar().last()).toBeDisabled();
  });
});
