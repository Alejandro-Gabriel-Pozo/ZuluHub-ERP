import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { tocar, violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { AccionesDelPresupuesto, type AccionConMotivo } from "./AccionesDelPresupuesto.cliente";

/** Aceptar en Chromium: uno vigente envía al primer toque; uno vencido pregunta primero, se puede cancelar y envía una sola vez. */
const router = { refresh: vi.fn(), push: vi.fn(), replace: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const PREGUNTA = "Este presupuesto está vencido. ¿Aceptarlo igual?";
const sinResponder: AccionConMotivo = () => new Promise(() => undefined);

const acciones = (vencido: boolean, aceptar: AccionConMotivo) => (
  <AccionesDelPresupuesto
    id="p1"
    estado="ENVIADO"
    vencido={vencido}
    anular={sinResponder}
    aceptar={aceptar}
    rechazar={sinResponder}
  />
);

describe("aceptar un presupuesto", () => {
  it("vigente: envía al primer toque, sin preguntar", async () => {
    const aceptar = vi.fn(sinResponder);
    await render(acciones(false, aceptar));
    tocar(page.getByRole("button", { name: "Registrar respuesta: aceptado" }));
    await expect.poll(() => aceptar.mock.calls.length).toBe(1);
    await expect.element(page.getByText(PREGUNTA)).not.toBeInTheDocument();
  });

  it("vencido: el primer toque solo pregunta, cancelar no envía y confirmar envía", async () => {
    const aceptar = vi.fn(sinResponder);
    await render(acciones(true, aceptar));
    tocar(page.getByRole("button", { name: "Registrar respuesta: aceptado" }));
    await expect.element(page.getByText(PREGUNTA)).toBeVisible();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
    tocar(page.getByRole("button", { name: "Cancelar" }));
    await expect.element(page.getByText(PREGUNTA)).not.toBeInTheDocument();
    expect(aceptar).not.toHaveBeenCalled();
    tocar(page.getByRole("button", { name: "Registrar respuesta: aceptado" }));
    // El botón que envía aparece recién con la pregunta.
    await expect.element(page.getByText(PREGUNTA)).toBeVisible();
    tocar(page.getByRole("button", { name: "Registrar respuesta: aceptado" }));
    await expect.poll(() => aceptar.mock.calls.length).toBe(1);
  });
});
