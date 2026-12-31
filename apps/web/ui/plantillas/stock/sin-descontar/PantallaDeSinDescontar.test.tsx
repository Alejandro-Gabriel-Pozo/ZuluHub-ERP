import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { violacionesDeAccesibilidad } from "../../../pruebas/ayudas";
import { texto } from "../../../../../../src/capacidades/vocabulario/vocabulario";
import { errorDeCodigo } from "../../../../../../src/capacidades/experiencia/respuesta";
import { ESPERA_ANTES_DE_CONFIRMAR_MS } from "../../../patrones/useEsperaTrasElAviso";
import { armarSinDescontar } from "./modelo-de-sin-descontar";
import { PantallaDeSinDescontar } from "./PantallaDeSinDescontar";
import { textosDeSinDescontar } from "./textos-de-sin-descontar";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const textos = textosDeSinDescontar();
const armar = (filas: Parameters<typeof armarSinDescontar>[0]["filas"], hayMas = false) =>
  armarSinDescontar(
    { filas, hayMas },
    {
      ticket: (n) => `Ticket N.º ${n}`,
      motivo: (c) => textos.motivos[c] ?? "",
      sinDetalle: "No se puede recalcular",
      conteo: (f) => `Hay un conteo del ${f}.`,
    },
    true,
  );
const fila = {
  id: "7",
  fecha: "2026-12-10",
  ticket: { id: "t1", numero: 12 },
  nombre: "Gaseosa",
  cantidad: "2.0000",
  motivo: "SIN_DEPOSITO_DE_VENTA",
  sePuedeDescontar: true,
  conteoPosterior: null,
};
const sinAcciones = {
  descontar: () => Promise.resolve({ ok: true as const, dato: { motivo: null } }),
  ajustar: () => Promise.resolve({ ok: true as const, dato: null }),
};

describe("PantallaDeSinDescontar", () => {
  it("muestra cada pendiente con su ticket enlazado, cantidad y motivo, sin violaciones de accesibilidad", async () => {
    await render(
      <PantallaDeSinDescontar
        vista={armar([fila], true)}
        puedeResolver
        acciones={sinAcciones}
        textos={textos}
      />,
    );
    await expect.element(page.getByText("Gaseosa", { exact: true })).toBeVisible();
    await expect
      .element(page.getByRole("link", { name: "Ticket N.º 12" }))
      .toHaveAttribute("href", "/ventas/tickets-del-dia/t1");
    await expect.element(page.getByText("Falta el depósito «De venta»")).toBeVisible();
    await expect.element(page.getByText("Hay más pendientes")).toBeVisible();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("sin permiso no hay botones; sin pendientes lo dice", async () => {
    await render(
      <PantallaDeSinDescontar
        vista={armar([fila])}
        puedeResolver={false}
        acciones={sinAcciones}
        textos={textos}
      />,
    );
    expect(page.getByRole("button").elements()).toHaveLength(0);
    await render(
      <PantallaDeSinDescontar
        vista={armar([])}
        puedeResolver
        acciones={sinAcciones}
        textos={textos}
      />,
    );
    await expect.element(page.getByText("No hay ventas sin descontar")).toBeVisible();
  });

  it("si queda en negativo, el segundo toque de «Descontar» confirma; «Ya lo ajusté» pide «Confirmar»", async () => {
    const descontar = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, error: errorDeCodigo("STOCK_CONTROL_AVISA") })
      .mockResolvedValue({ ok: true, dato: { motivo: null } });
    const ajustar = vi.fn().mockResolvedValue({ ok: true, dato: null });
    await render(
      <PantallaDeSinDescontar
        vista={armar([fila])}
        puedeResolver
        acciones={{ descontar, ajustar }}
        textos={textos}
      />,
    );
    await page.getByRole("button", { name: "Descontar" }).click();
    await expect.element(page.getByText(texto({}, "stock.error.control_avisa"))).toBeVisible();
    // Pasado el instante del mismo gesto, el segundo toque sí confirma.
    await new Promise((listo) => setTimeout(listo, ESPERA_ANTES_DE_CONFIRMAR_MS + 50));
    await page.getByRole("button", { name: "Descontar" }).click();
    await expect
      .poll(() => descontar.mock.calls)
      .toEqual([
        ["7", false],
        ["7", true],
      ]);
    await page.getByRole("button", { name: "Ya lo ajusté" }).click();
    expect(ajustar).not.toHaveBeenCalled();
    await new Promise((listo) => setTimeout(listo, ESPERA_ANTES_DE_CONFIRMAR_MS + 50));
    await page.getByRole("button", { name: "Confirmar" }).click();
    await expect.poll(() => ajustar.mock.calls).toEqual([["7"]]);
  });

  it("un doble toque en «Ya lo ajusté» no confirma solo", async () => {
    const ajustar = vi.fn().mockResolvedValue({ ok: true, dato: null });
    await render(
      <PantallaDeSinDescontar
        vista={armar([fila])}
        puedeResolver
        acciones={{ ...sinAcciones, ajustar }}
        textos={textos}
      />,
    );
    await page.getByRole("button", { name: "Ya lo ajusté" }).dblClick();
    await expect.element(page.getByRole("button", { name: "Confirmar" })).toBeVisible();
    expect(ajustar).not.toHaveBeenCalled();
  });

  it("si al descontar todavía falta el depósito, lo dice en un aviso", async () => {
    const descontar = vi
      .fn()
      .mockResolvedValue({ ok: true, dato: { motivo: "SIN_DEPOSITO_DE_VENTA" } });
    await render(
      <PantallaDeSinDescontar
        vista={armar([fila])}
        puedeResolver
        acciones={{ ...sinAcciones, descontar }}
        textos={textos}
      />,
    );
    await page.getByRole("button", { name: "Descontar" }).click();
    await expect.element(page.getByRole("alert")).toHaveTextContent("Falta el depósito «De venta»");
  });
});
