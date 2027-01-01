import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { errorDeCodigo } from "../../../../../src/capacidades/experiencia/respuesta";
import { violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import "../../tokens.css";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { armarLosBloqueos, type DatosDeLaListaDeBloqueos } from "./modelo-de-bloqueos";
import { PantallaDeBloqueos } from "./PantallaDeBloqueos";

/**
 * La lista de «Bloqueos» en Chromium real. Previene: un terminado arriba de lo que hay que atender, con «Levantar» o sin decir que terminó, y una fila que se sale a 360 px con letra grande.
 */
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

const bloqueo = (
  id: string,
  estado: DatosDeLaListaDeBloqueos["bloqueos"][number]["estado"],
  extra: Partial<DatosDeLaListaDeBloqueos["bloqueos"][number]> = {},
) => ({
  id,
  habitacion: "101",
  desde: "2026-12-11",
  hasta: "2026-12-11",
  horaDesde: "10:00",
  horaHasta: "16:00",
  sinFin: false,
  noches: 0,
  motivo: id,
  estado,
  levantadoDesde: estado === "LEVANTADO" ? "2026-12-11" : null,
  ...extra,
});

async function mostrar(levantar: AccionDeFormulario, ...bloqueos: ReturnType<typeof bloqueo>[]) {
  const lista = armarLosBloqueos(
    {
      hoy: "2026-12-11",
      ayer: "2026-12-10",
      ahora: "2026-12-11T17:00",
      habitaciones: [],
      reservas: [],
      paraResolver: [],
      bloqueos,
    },
    { levantarBloqueo: true },
  );
  await render(
    <PantallaDeBloqueos
      lista={lista}
      nuevaClave={() => "clave"}
      acciones={{
        crear: () => levantar,
        levantar: () => levantar,
        cambiarDeHabitacion: () => levantar,
      }}
    />,
  );
}

const sinAccion: AccionDeFormulario = () => Promise.resolve({ error: null });

describe("lista de «Bloqueos»", () => {
  it("los terminados van al final, sin «Levantar» y diciendo cuándo; entra a 360 y 390 px con letra 16, 28 y 34", async () => {
    await mostrar(
      sinAccion,
      bloqueo("Fumigación", "TERMINADO"),
      bloqueo("Renovado", "VIGENTE", { horaDesde: "16:00", horaHasta: "22:00" }),
      bloqueo("Obra", "VIGENTE", { sinFin: true, hasta: "2200-12-31", horaHasta: null }),
      bloqueo("Anulado", "LEVANTADO"),
    );
    const filas = page.getByRole("listitem");
    await expect.element(filas.first().getByText("Renovado", { exact: true })).toBeVisible();
    await expect.element(filas.last().getByText("Fumigación", { exact: true })).toBeVisible();
    await expect
      .element(filas.last().getByText("El bloqueo terminó el 11/12/2026 a las 16:00."))
      .toBeVisible();
    expect(filas.last().getByRole("button").elements()).toHaveLength(0);
    expect(page.getByRole("button", { name: "Levantar" }).elements()).toHaveLength(2);
    await expect.element(page.getByText("Anulado")).not.toBeVisible();
    await page.getByRole("button", { name: "Ver también los levantados" }).click();
    await expect.element(page.getByText("Anulado")).toBeVisible();
    const antes = document.documentElement.style.fontSize;
    try {
      for (const letra of ["16px", "28px", "34px"]) {
        document.documentElement.style.fontSize = letra;
        for (const ancho of [360, 390]) {
          await page.viewport(ancho, 2400);
          expect(
            document.documentElement.scrollWidth,
            `${letra} ${String(ancho)}`,
          ).toBeLessThanOrEqual(ancho);
        }
      }
      expect(await violacionesDeAccesibilidad()).toEqual([]);
    } finally {
      document.documentElement.style.fontSize = antes;
      await page.viewport(1280, 800);
    }
  });

  it("si terminó con la ventana abierta, «Levantar» (doble toque, un envío) lo dice", async () => {
    const levantar = vi.fn<AccionDeFormulario>(() =>
      Promise.resolve({ error: errorDeCodigo("RESERVAS_BLOQUEO_TERMINADO") }),
    );
    await mostrar(levantar, bloqueo("Fumigación", "VIGENTE"));
    await page.getByRole("button", { name: "Levantar" }).click();
    const ventana = page.getByRole("dialog");
    await userEvent.dblClick(ventana.getByRole("button", { name: "Levantar" }));
    await expect
      .element(ventana.getByText("El bloqueo ya terminó: no hace falta levantarlo."))
      .toBeVisible();
    expect(levantar).toHaveBeenCalledTimes(1);
  });
});
