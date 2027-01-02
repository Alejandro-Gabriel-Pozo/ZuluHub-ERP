import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { VentanaDeDesvincular, VentanaDeVincular } from "./VentanasDeVinculos.cliente";

/**
 * Las ventanas de «Sucursales vinculadas» en Chromium real (maqueta «Tarifas», DEC-RES-077). Previene: ofrecer «Vincular» sin ninguna sucursal elegida o cuando algo lo impide, y un envío
 * que no lleve las sucursales marcadas.
 */
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

const COMUN = { cancelar: "Cancelar", cerrar: "Cerrar" };
const vincular = (impedimento: string | null) => ({
  abrir: "Vincular sucursales",
  confirmar: "Vincular",
  atajos: null,
  impedimento,
  opciones: [
    { sucursalId: "s-1", nombre: "Lago", impedimento: null },
    { sucursalId: "s-2", nombre: "Sur", impedimento: "Sur ya tiene una tarifa con ese nombre." },
  ],
});

const abrir = async () => page.getByRole("button", { name: "Vincular sucursales" }).click();
const enviar = () => page.getByRole("button", { name: "Vincular", exact: true });

describe("vincular sucursales", () => {
  it("sin marcar no se ofrece enviar; marcada una libre, envía esa; pasa axe", async () => {
    const accion = vi.fn((previo: unknown, datos: FormData) => {
      void previo;
      expect(datos.getAll("sucursales")).toEqual(["s-1"]);
      return Promise.resolve({ error: null });
    });
    await render(<VentanaDeVincular vincular={vincular(null)} accion={accion} {...COMUN} />);
    await abrir();
    await expect.element(enviar()).toBeDisabled();
    await page.getByLabelText("Lago").click();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
    await enviar().click();
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
  });

  it("una sucursal que ya tiene ese nombre lo dice y no deja enviar", async () => {
    await render(<VentanaDeVincular vincular={vincular(null)} accion={vi.fn()} {...COMUN} />);
    await abrir();
    await page.getByLabelText("Sur").click();
    await expect.element(page.getByText("Sur ya tiene una tarifa con ese nombre.")).toBeVisible();
    await expect.element(enviar()).toBeDisabled();
  });

  it("con un tipo sin asignar lo dice y no deja enviar", async () => {
    await render(
      <VentanaDeVincular
        vincular={vincular("Asigná un tipo de la empresa a: Cabaña.")}
        accion={vi.fn()}
        {...COMUN}
      />,
    );
    await abrir();
    await expect.element(page.getByText("Asigná un tipo de la empresa a: Cabaña.")).toBeVisible();
    await page.getByLabelText("Lago").click();
    await expect.element(enviar()).toBeDisabled();
  });

  // El servidor cuenta las ya vinculadas: quien ya está en un grupo de 1 (ella sola) puede marcar 9; la décima se pasa.
  it("con 9 marcadas se envía; con 10 dice cuántas desmarcar y no deja enviar", async () => {
    const nombres = Array.from({ length: 10 }, (_, i) => `Sucursal ${i + 1}`);
    const ids = nombres.map((_, i) => `s-${i + 1}`);
    await render(
      <VentanaDeVincular
        vincular={{
          ...vincular(null),
          opciones: nombres.map((nombre, i) => ({
            sucursalId: ids[i] as string,
            nombre,
            impedimento: null,
          })),
          atajos: {
            rotulo: "Marcar un grupo",
            maximo: 9,
            desmarca: ["Se pueden vincular hasta 10 sucursales. Desmarcá 1."],
            grupos: [
              {
                id: "g",
                nombre: "Todas",
                marcar: ids,
                noMarcadas: [],
                marcadas: ids.concat("x").map((_, n) => `Todas: marcadas ${n} de 10.`),
                nada: null,
              },
            ],
          },
        }}
        accion={vi.fn()}
        {...COMUN}
      />,
    );
    await abrir();
    await page.getByRole("button", { name: "Todas" }).click();
    await expect.element(page.getByText("Todas: marcadas 10 de 10.")).toBeVisible();
    await expect
      .element(page.getByText("Se pueden vincular hasta 10 sucursales. Desmarcá 1."))
      .toBeVisible();
    await expect.element(enviar()).toBeDisabled();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
    await page.getByLabelText("Sucursal 10").click();
    await expect.element(page.getByText("Todas: marcadas 9 de 10.")).toBeVisible();
    await expect.element(enviar()).toBeEnabled();
  });

  it("desvincular dice de cuál y qué queda", async () => {
    const accion = vi.fn(() => Promise.resolve({ error: null }));
    await render(
      <VentanaDeDesvincular
        abrir="Desvincular"
        sucursal="Lago"
        aviso="Queda como está y se edita por separado."
        accion={accion}
        {...COMUN}
      />,
    );
    await page.getByRole("button", { name: "Desvincular Lago", exact: true }).click();
    await expect.element(page.getByRole("dialog").getByText("Lago", { exact: true })).toBeVisible();
    await expect.element(page.getByText("Queda como está y se edita por separado.")).toBeVisible();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("con varias sucursales, cada botón se anuncia con la suya y se ve igual", async () => {
    await render(
      <>
        {["Casa central", "Lago"].map((sucursal) => (
          <VentanaDeDesvincular
            key={sucursal}
            abrir="Desvincular"
            sucursal={sucursal}
            aviso="Queda como está y se edita por separado."
            accion={() => Promise.resolve({ error: null })}
            {...COMUN}
          />
        ))}
      </>,
    );
    for (const nombre of ["Desvincular Casa central", "Desvincular Lago"]) {
      await expect.element(page.getByRole("button", { name: nombre, exact: true })).toBeVisible();
    }
    expect(page.getByRole("button", { name: "Desvincular", exact: true }).query()).toBeNull();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });
});
