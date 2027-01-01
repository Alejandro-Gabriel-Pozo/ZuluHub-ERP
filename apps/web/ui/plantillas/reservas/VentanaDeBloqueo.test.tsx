import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import "../../tokens.css";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { armarLosBloqueos } from "./modelo-de-bloqueos";
import { VentanaDeBloqueo } from "./VentanasDeBloqueos.cliente";

/**
 * «Bloquear habitación» por noches, por horas y sin fecha de fin, en Chromium real (DEC-RES-175 y 179). Previene: mandar un «Hasta» que quedó cargado al marcar «Sin fecha de fin», enviar con una
 * sola hora o con el fin antes del inicio, no listar a quien está en esas horas, dos envíos por un doble toque y una ventana que se sale a 360 px con letra grande.
 */
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

const lista = armarLosBloqueos(
  {
    hoy: "2026-12-11",
    ayer: "2026-12-10",
    ahora: "2026-12-11T00:30",
    habitaciones: [{ id: "h1", nombre: "101" }],
    bloqueos: [],
    paraResolver: [],
    reservas: [
      {
        id: "sale",
        habitacionId: "h1",
        titular: "Luis Sosa",
        desde: "2026-12-09",
        hasta: "2026-12-11",
        presente: { desde: null, hasta: "2026-12-11T10:00" },
      },
      {
        id: "llega",
        habitacionId: "h1",
        titular: "Ana Paz",
        desde: "2026-12-11",
        hasta: "2026-12-13",
        presente: { desde: "2026-12-11T14:00", hasta: "2026-12-13T10:00" },
      },
    ],
  },
  { crearBloqueo: true },
);

async function abrir() {
  const enviados: Record<string, unknown>[] = [];
  const accion = vi.fn<AccionDeFormulario>((_previo, datos) => {
    enviados.push(Object.fromEntries(datos));
    return Promise.resolve({ error: null });
  });
  const b = lista.bloquear;
  if (b === null) throw new Error("sin «Bloquear habitación»");
  await render(
    <VentanaDeBloqueo
      abrir={b.texto}
      accion={accion}
      textos={lista.textos}
      habitaciones={b.habitaciones}
      hoy={b.hoy}
      ayer={b.ayer}
      manana={b.manana}
      reservas={b.reservas}
    />,
  );
  await page.getByRole("button", { name: "Bloquear habitación" }).click();
  const ventana = page.getByRole("dialog");
  const grupo = (nombre: string) => ventana.getByRole("group", { name: nombre });
  return {
    accion,
    enviados,
    ventana,
    desde: grupo("Desde").getByLabelText("Desde", { exact: true }),
    horaDesde: grupo("Desde").getByLabelText("Hora", { exact: true }),
    hasta: grupo("Hasta").getByLabelText("Hasta", { exact: true }),
    horaHasta: grupo("Hasta").getByLabelText("Hora", { exact: true }),
    sinFin: ventana.getByRole("checkbox", { name: "Sin fecha de fin" }),
    motivo: ventana.getByLabelText("Motivo", { exact: true }),
    enviar: ventana.getByRole("button", { name: /^(Guardar|Bloquear igual)$/ }),
  };
}

describe("«Bloquear habitación»", () => {
  it("con una sola hora o con el fin antes del inicio lo dice y no deja enviar", async () => {
    const v = await abrir();
    await v.motivo.fill("Limpieza");
    await v.desde.fill("2026-12-20");
    await v.hasta.fill("2026-12-20");
    await expect.element(v.enviar).toBeDisabled();
    await v.horaDesde.fill("16:00");
    await expect.element(v.ventana.getByText("Cargá las dos horas, o ninguna.")).toBeVisible();
    await expect.element(v.enviar).toBeDisabled();
    await v.horaHasta.fill("15:00");
    await expect
      .element(v.ventana.getByText("El fin tiene que ser posterior al inicio."))
      .toBeVisible();
    await expect.element(v.enviar).toBeDisabled();
    await v.horaHasta.fill("22:00");
    await expect.element(v.enviar).toBeEnabled();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
    await userEvent.dblClick(v.enviar);
    await vi.waitFor(() => expect(v.accion).toHaveBeenCalledTimes(1));
    expect(v.enviados[0]).toMatchObject({
      desde: "2026-12-20",
      horaDesde: "16:00",
      hasta: "2026-12-20",
      horaHasta: "22:00",
    });
    expect(v.enviados[0]).not.toHaveProperty("sinFin");
  });

  it("«Sin fecha de fin» oculta «Hasta» sin mandarlo, deja el foco en la casilla y al desmarcar vuelve lo cargado", async () => {
    const v = await abrir();
    await v.motivo.fill("Obra");
    await v.desde.fill("2026-12-20");
    await v.hasta.fill("2026-12-22");
    await v.horaHasta.fill("10:00");
    await v.sinFin.click();
    await expect.element(v.ventana.getByRole("group", { name: "Hasta" })).not.toBeInTheDocument();
    await expect.element(v.sinFin).toHaveFocus();
    await expect.element(v.enviar).toBeEnabled();
    await v.sinFin.click();
    await expect.element(v.hasta).toHaveValue("2026-12-22");
    await expect.element(v.horaHasta).toHaveValue("10:00");
    await expect.element(v.sinFin).toHaveFocus();
    await v.sinFin.click();
    await v.enviar.click();
    await vi.waitFor(() => expect(v.accion).toHaveBeenCalledTimes(1));
    expect(v.enviados[0]).toMatchObject({ desde: "2026-12-20", sinFin: "on" });
    expect(v.enviados[0]).not.toHaveProperty("hasta");
    expect(v.enviados[0]).not.toHaveProperty("horaHasta");
  });

  it("con horas ofrece empezar ayer", async () => {
    const v = await abrir();
    await expect.element(v.desde).toHaveAttribute("min", "2026-12-11");
    await v.horaDesde.fill("23:00");
    await expect.element(v.desde).toHaveAttribute("min", "2026-12-10");
  });

  it("las dos clases de reservas salen cada una con su frase y las dos viajan aceptadas; entra a 360 y 390 px con letra grande", async () => {
    const v = await abrir();
    await v.motivo.fill("Obra");
    await v.desde.fill("2026-12-11");
    await v.horaDesde.fill("08:00");
    await v.hasta.fill("2026-12-12");
    await v.horaHasta.fill("09:00");
    for (const texto of [
      "Hay 1 reserva en esas noches.",
      "Ana Paz · ",
      "Hay 1 reserva en esas horas.",
      "Luis Sosa · ",
    ]) {
      await expect.element(v.ventana.getByText(texto, { exact: false })).toBeVisible();
    }
    const antes = document.documentElement.style.fontSize;
    try {
      for (const letra of ["28px", "34px"]) {
        document.documentElement.style.fontSize = letra;
        for (const ancho of [360, 390]) {
          await page.viewport(ancho, 2400);
          const caja = v.ventana.element() as HTMLElement;
          expect(caja.scrollWidth, `${letra} ${String(ancho)}`).toBeLessThanOrEqual(
            caja.clientWidth,
          );
        }
      }
      expect(await violacionesDeAccesibilidad()).toEqual([]);
    } finally {
      document.documentElement.style.fontSize = antes;
      await page.viewport(1280, 800);
    }
    await v.enviar.click();
    await vi.waitFor(() => expect(v.accion).toHaveBeenCalledTimes(1));
    expect(v.enviados[0]?.["reservasAceptadas"]).toBe("llega,sale");
  });
});
