import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { tocar, violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { errorDeCodigo } from "../../../../../src/capacidades/experiencia/respuesta";
import type { AccionConMotivo } from "./AccionesDelPresupuesto.cliente";
import { BloqueDeReferencia, type ReferenciaEnPantalla } from "./BloqueDeReferencias.cliente";

/** El bloque de orden de compra y expediente en Chromium: qué ofrece según la situación, que no envía sin archivo y que confirma al primer toque. */
const router = { refresh: vi.fn(), push: vi.fn(), replace: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const sinResponder: AccionConMotivo = () => new Promise(() => undefined);
const bloque = (
  situacion: ReferenciaEnPantalla["situacion"],
  confirmar: AccionConMotivo = sinResponder,
  conAcciones = true,
  quitar: AccionConMotivo = sinResponder,
) => (
  <BloqueDeReferencia
    presupuestoId="p1"
    clase="ORDEN_DE_COMPRA"
    referencia={{ situacion, version: 1 }}
    acciones={conAcciones ? { adjuntar: sinResponder, confirmar, quitar } : null}
  />
);
const boton = (nombre: string) => page.getByRole("button", { name: nombre, exact: true });

describe("la orden de compra en el detalle", () => {
  // Va primero: una acción que nunca responde (las de abajo) deja en espera a las siguientes, porque React las encadena.
  it.each([
    [
      errorDeCodigo("PRESUPUESTOS_ADJUNTOS_NO_DISPONIBLES"),
      "Los adjuntos no están disponibles. Avisá al administrador.",
    ],
    [
      {
        ...errorDeCodigo("SIN_PERMISO"),
        clave: "error.sin_permiso_con_nombre" as const,
        parametros: { permiso: "Registrar la respuesta" },
      },
      "No tenés permiso para hacer esto. Pedíselo a alguien con el permiso «Registrar la respuesta».",
    ],
  ])("el rechazo del servidor se lee con su salida (%#)", async (error, mensaje) => {
    const confirmar: AccionConMotivo = () => Promise.resolve({ estado: "ERROR", error });
    await render(bloque("SIN_CARGAR", confirmar));
    tocar(boton("Confirmar sin archivo"));
    await expect.element(page.getByText(mensaje)).toBeVisible();
  });

  it("sin cargar: adjuntar apagado hasta elegir un archivo; confirmar envía al primer toque", async () => {
    const confirmar = vi.fn(sinResponder);
    await render(bloque("SIN_CARGAR", confirmar));
    await expect.element(boton("Adjuntar")).toBeDisabled();
    await expect.element(boton("Quitar")).not.toBeInTheDocument();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
    tocar(boton("Confirmar sin archivo"));
    await expect.poll(() => confirmar.mock.calls.length).toBe(1);
  });

  it("un archivo de más de 3,5 MB no se envía y el mensaje dice el límite", async () => {
    await render(bloque("SIN_CARGAR"));
    const grande = new File([new Uint8Array(3_670_017)], "orden.pdf", { type: "application/pdf" });
    await userEvent.upload(page.getByLabelText("Archivo adjunto"), grande);
    await expect.element(page.getByText("El archivo supera el límite de 3,5 MB.")).toBeVisible();
    await expect.element(boton("Adjuntar")).toBeDisabled();
  });

  it("con archivo: se descarga y se puede quitar; no se confirma ni queda un selector vacío", async () => {
    await render(bloque("ARCHIVO"));
    await expect
      .element(page.getByRole("link", { name: "Descargar" }))
      .toHaveAttribute("href", "/presupuestos/p1/referencia/ORDEN_DE_COMPRA");
    await expect.element(boton("Quitar")).toBeVisible();
    await expect.element(boton("Confirmar sin archivo")).not.toBeInTheDocument();
    await expect.element(page.getByText("Archivo adjunto")).toBeVisible();
    await expect.element(boton("Adjuntar")).not.toBeInTheDocument();
    expect(document.querySelector('input[type="file"]')).toBeNull();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("confirmado: lo dice y ofrece quitar", async () => {
    await render(bloque("CONFIRMADA"));
    await expect.element(page.getByText("Confirmado sin archivo")).toBeVisible();
    await expect.element(boton("Quitar")).toBeVisible();
  });

  const PREGUNTA = "¿Quitar este archivo del presupuesto?";

  it("quitar un archivo pide confirmar: cancelar no envía; confirmar dos veces envía una sola", async () => {
    const quitar = vi.fn(sinResponder);
    await render(bloque("ARCHIVO", sinResponder, true, quitar));
    tocar(boton("Quitar"));
    const cuadro = page.getByRole("dialog", { name: PREGUNTA });
    await expect.element(cuadro).toBeVisible();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
    tocar(cuadro.getByRole("button", { name: "Cancelar" }));
    await expect.element(cuadro).not.toBeInTheDocument();
    expect(quitar).not.toHaveBeenCalled();

    tocar(boton("Quitar"));
    // El mismo botón, tocado dos veces seguidas (mientras envía cambia de nombre).
    await expect.element(cuadro).toBeVisible();
    const confirmar = cuadro.getByRole("button", { name: "Quitar", exact: true }).element();
    (confirmar as HTMLButtonElement).click();
    (confirmar as HTMLButtonElement).click();
    await expect.poll(() => quitar.mock.calls.length).toBe(1);
    await expect.element(cuadro.getByRole("button", { name: "Cancelar" })).toBeDisabled();
    expect(quitar).toHaveBeenCalledTimes(1);
  });

  it("confirmado sin archivo no pregunta por un archivo: quita al toque", async () => {
    const quitar = vi.fn(sinResponder);
    await render(bloque("CONFIRMADA", sinResponder, true, quitar));
    tocar(boton("Quitar"));
    await expect.poll(() => quitar.mock.calls.length).toBe(1);
    await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
  });

  it("sin acciones (rechazado o anulado) no hay botones", async () => {
    await render(bloque("CONFIRMADA", sinResponder, false));
    await expect.element(page.getByRole("button")).not.toBeInTheDocument();
  });
});
