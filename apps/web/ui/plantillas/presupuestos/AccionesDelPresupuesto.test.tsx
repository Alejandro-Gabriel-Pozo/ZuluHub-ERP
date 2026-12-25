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
    confirmarAlAceptar={vencido}
    conPdf
    firmar={sinResponder}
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

describe("lo que ofrece cada estado", () => {
  const ofrece = async (
    estado: "BORRADOR" | "ENVIADO" | "ACEPTADO" | "RECHAZADO" | "ANULADO",
    conPdf = true,
  ) => {
    await render(
      <AccionesDelPresupuesto
        id="p1"
        estado={estado}
        confirmarAlAceptar={false}
        conPdf={conPdf}
        firmar={sinResponder}
        anular={sinResponder}
        aceptar={sinResponder}
        rechazar={sinResponder}
      />,
    );
    return (nombre: string) => document.body.textContent.split(nombre).length - 1 > 0;
  };

  it("borrador: ver el borrador y firmar; no descargar", async () => {
    const hay = await ofrece("BORRADOR");
    expect([hay("Ver borrador"), hay("Firmar y marcar como enviado")]).toEqual([true, true]);
    expect(hay("Descargar definitivo")).toBe(false);
    await expect
      .element(page.getByRole("link", { name: "Ver borrador" }))
      .toHaveAttribute("href", "/presupuestos/p1/pdf");
  });

  it.each(["ENVIADO", "ACEPTADO", "RECHAZADO"] as const)(
    "%s: descargar el definitivo; ni borrador ni firmar",
    async (estado) => {
      const hay = await ofrece(estado);
      expect(hay("Descargar definitivo")).toBe(true);
      expect(hay("Ver borrador") || hay("Firmar y marcar como enviado")).toBe(false);
    },
  );

  it("anulado: nada", async () => {
    await ofrece("ANULADO");
    expect(document.body.textContent.trim()).toBe("");
  });

  it("firmar envía una sola vez", async () => {
    const firmar = vi.fn(sinResponder);
    await render(
      <AccionesDelPresupuesto
        id="p1"
        estado="BORRADOR"
        confirmarAlAceptar={false}
        conPdf={false}
        firmar={firmar}
        anular={sinResponder}
        aceptar={sinResponder}
        rechazar={sinResponder}
      />,
    );
    const boton = page.getByRole("button", { name: "Firmar y marcar como enviado" });
    tocar(boton);
    tocar(boton);
    await expect.poll(() => firmar.mock.calls.length).toBe(1);
  });

  it("borrador: también se registra la respuesta, sin firmar", async () => {
    const hay = await ofrece("BORRADOR", false);
    expect([hay("Registrar respuesta: aceptado"), hay("Registrar respuesta: rechazado")]).toEqual([
      true,
      true,
    ]);
  });

  it.each(["ACEPTADO", "RECHAZADO"] as const)(
    "%s sin firmar: no ofrece descargar un PDF que no existe",
    async (estado) => {
      const hay = await ofrece(estado, false);
      expect(hay("Descargar definitivo")).toBe(false);
    },
  );
});
