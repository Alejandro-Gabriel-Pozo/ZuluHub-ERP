import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import "../../tokens.css";
import type { ResultadoDeHoja } from "../../patrones/HojaDeAccionConMotivo.cliente";
import { HojaDeResolverLaSena } from "./ResolverLaSena.cliente";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined }) }));

/**
 * «Retener» y «Dejar a favor del cliente» la seña de una cancelada. Previene: resolver dos veces por un doble toque, apartarse de lo propuesto sin motivo y ofrecer a quien no puede sin decirle a quién pedírselo.
 */
const TEXTOS = {
  titulo: "Seña de la reserva cancelada",
  retener: "Retener",
  dejarAFavor: "Dejar a favor del cliente",
  propuesto: "Propuesto según la política del hotel",
  anular: "Anular",
  importe: "Importe",
  motivo: "Motivo",
  cancelar: "Cancelar",
  cerrar: "Cerrar",
  sinConexion: "Sin conexión",
};
const envio = () =>
  vi.fn((previo: ResultadoDeHoja, datos: FormData) => {
    void previo;
    void datos;
    // Tarda como un servidor: el segundo toque llega con el primero en vuelo.
    return new Promise<ResultadoDeHoja>((resolver) => {
      setTimeout(() => {
        resolver({ estado: "INICIAL" });
      }, 200);
    });
  });
const hoja = (
  accion: ReturnType<typeof envio>,
  tipo: "RETENCION" | "A_FAVOR" = "RETENCION",
  sinPermiso: string | null = null,
  destino: "RETENCION" | "A_FAVOR" = "RETENCION",
) => (
  <HojaDeResolverLaSena
    accion={accion}
    tipo={tipo}
    detalle="26/12 · $ 100,00"
    propuesto={{ importe: "100.00", conFormato: "$ 100,00", destino }}
    textos={TEXTOS}
    ofrecida
    sinPermiso={sinPermiso}
  />
);
const boton = (nombre: string) => page.getByRole("button", { name: nombre });
const confirmar = () => page.getByRole("dialog").getByRole("button", { name: "Retener" });
const importe = () => page.getByRole("textbox", { name: "Importe" });
const motivo = () => page.getByRole("textbox", { name: "Motivo" });

describe("resolver la seña de una cancelada", () => {
  it("confirmar lo propuesto no pide motivo, y el doble toque es un solo envío con ese importe", async () => {
    const accion = envio();
    await render(hoja(accion));
    await userEvent.click(boton("Retener"));
    await userEvent.dblClick(confirmar());
    await vi.waitFor(() => {
      expect(accion).toHaveBeenCalledTimes(1);
    });
    expect(accion.mock.calls[0]?.[1].get("importe")).toBe("100.00");
  });

  it("con otro importe no se confirma sin motivo", async () => {
    await render(hoja(envio()));
    await userEvent.click(boton("Retener"));
    await userEvent.fill(importe(), "40");
    await userEvent.tab();
    await expect.element(confirmar()).toBeDisabled();
    await userEvent.fill(motivo(), "Acordado");
    await expect.element(confirmar()).toBeEnabled();
  });

  it("dejar a favor siempre pide motivo y no precarga el importe", async () => {
    await render(hoja(envio(), "A_FAVOR"));
    await userEvent.click(boton("Dejar a favor del cliente"));
    await expect.element(importe()).toHaveValue("");
    await expect
      .element(page.getByRole("dialog").getByRole("button", { name: "Dejar a favor del cliente" }))
      .toBeDisabled();
  });

  it("si la política propone dejar a favor, confirmarlo no pide motivo", async () => {
    const accion = envio();
    await render(hoja(accion, "A_FAVOR", null, "A_FAVOR"));
    await userEvent.click(boton("Dejar a favor del cliente"));
    await userEvent.click(
      page.getByRole("dialog").getByRole("button", { name: "Dejar a favor del cliente" }),
    );
    await vi.waitFor(() => {
      expect(accion).toHaveBeenCalledTimes(1);
    });
    expect(accion.mock.calls[0]?.[1].get("importe")).toBe("100.00");
  });

  it("sin importe o en $ 0 la confirmación sale apagada", async () => {
    await render(hoja(envio()));
    await userEvent.click(boton("Retener"));
    await userEvent.fill(motivo(), "Acordado");
    for (const monto of ["", "0"]) {
      await userEvent.fill(importe(), monto);
      await userEvent.tab();
      await expect.element(confirmar()).toBeDisabled();
    }
  });

  it("sin permiso el botón va apagado y dice a quién pedírselo", async () => {
    await render(hoja(envio(), "A_FAVOR", "Pedíselo a alguien con el permiso."));
    await expect.element(boton("Dejar a favor del cliente")).toBeDisabled();
    await expect.element(page.getByText("Pedíselo a alguien con el permiso.")).toBeVisible();
  });
});
