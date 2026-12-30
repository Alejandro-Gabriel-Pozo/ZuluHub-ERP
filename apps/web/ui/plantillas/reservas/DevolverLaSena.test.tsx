import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import "../../tokens.css";
import { DevolverLaSena } from "./DevolverLaSena.cliente";
import estilos from "./Reserva.module.css";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined }) }));

/**
 * «Devolver» una seña desde la cuenta de la estadía. Previene: devolver dos veces por un doble toque y mandar la plata desde una caja que nadie eligió cuando hay dos abiertas.
 */
const TEXTOS = {
  caja: "Caja",
  sinElegirCaja: "Elegí",
  sinCaja: "No hay caja abierta.",
  abrirCaja: "Abrir caja",
  cancelar: "Cancelar",
};
const MEDIOS = [{ medioDePagoId: "m1", tipo: "EFECTIVO", nombre: "Efectivo", cuentas: [] }];
const UNA = [{ cajaId: "c1", etiqueta: "Recepción" }];
const DOS = [...UNA, { cajaId: "c2", etiqueta: "Bar" }];

const hoja = (
  devolver: (pedido: unknown) => Promise<never>,
  cajas: readonly { cajaId: string; etiqueta: string }[] = UNA,
  ofrecida = true,
) => (
  <DevolverLaSena
    cobroId="cobro-1"
    detalle="26/12 · $ 150,00"
    cajas={cajas}
    medios={MEDIOS}
    textos={TEXTOS}
    devolver={devolver}
    ofrecida={ofrecida}
  />
);
const entra = () =>
  vi.fn((pedido: unknown) => {
    void pedido;
    // Tarda como un servidor: el segundo toque llega con el primero en vuelo.
    return new Promise<never>((resolver) => {
      setTimeout(() => {
        resolver({ ok: true, dato: { yaEstaba: false } } as never);
      }, 200);
    });
  });
const abrir = () => userEvent.click(page.getByRole("button", { name: "Devolver" }));
const completar = async () => {
  await userEvent.selectOptions(page.getByRole("combobox", { name: "Medio" }), "m1");
  await userEvent.fill(page.getByRole("textbox", { name: "Importe" }), "50");
  await userEvent.fill(page.getByRole("textbox", { name: "Motivo" }), "La pidió");
};
const enviar = () => page.getByRole("button", { name: "Devolver" });

describe("«Devolver» una seña", () => {
  it("con una sola caja no la pregunta, y el doble toque es un solo pedido con la seña y la caja", async () => {
    const devolver = entra();
    await render(hoja(devolver));
    await abrir();
    await completar();
    expect(page.getByRole("combobox", { name: "Caja" }).elements()).toHaveLength(0);
    await userEvent.dblClick(enviar());
    await vi.waitFor(() => {
      expect(devolver).toHaveBeenCalledTimes(1);
    });
    expect(devolver.mock.calls[0]?.[0]).toMatchObject({
      ingresoId: "cobro-1",
      cajaId: "c1",
      medioDePagoId: "m1",
      cuentaDeCobroId: null,
      motivo: "La pidió",
    });
  });

  it("con dos cajas abiertas no se envía hasta elegir de cuál sale", async () => {
    const devolver = entra();
    await render(hoja(devolver, DOS));
    await abrir();
    await completar();
    await expect.element(enviar()).toBeDisabled();
    await userEvent.selectOptions(page.getByRole("combobox", { name: "Caja" }), "c2");
    await userEvent.click(enviar());
    await vi.waitFor(() => {
      expect(devolver).toHaveBeenCalledTimes(1);
    });
    expect(devolver.mock.calls[0]?.[0]).toMatchObject({ cajaId: "c2" });
  });

  it("sin caja abierta lo dice y no hay formulario; sin ofrecerse no hay botón", async () => {
    const vista = await render(hoja(entra(), []));
    await abrir();
    await expect.element(page.getByText("No hay caja abierta.")).toBeVisible();
    expect(page.getByRole("textbox").elements()).toHaveLength(0);
    await userEvent.click(page.getByRole("button", { name: "Cancelar" }));
    await expect.element(page.getByRole("button", { name: "Devolver" })).toBeVisible();
    await vista.unmount();
    await render(hoja(entra(), UNA, false));
    expect(page.getByRole("button", { name: "Devolver" }).elements()).toHaveLength(0);
  });

  it("con la hoja abierta se esconde «Anular» y, con letra grande en un celular, nada corre la pantalla", async () => {
    document.documentElement.style.fontSize = "28px";
    try {
      for (const ancho of [390, 360]) {
        await page.viewport(ancho, 640);
        const vista = await render(
          <ul style={{ padding: 0, margin: 0 }}>
            <li className={estilos["renglon"]}>
              <span>26/12/2026</span>
              <DevolverLaSena
                cobroId="cobro-1"
                detalle="26/12 · $ 150,00"
                cajas={DOS}
                medios={MEDIOS}
                textos={TEXTOS}
                devolver={entra()}
                ofrecida
                junto={<button type="button">Anular</button>}
              />
            </li>
          </ul>,
        );
        await abrir();
        expect(page.getByRole("button", { name: "Anular" }).elements()).toHaveLength(0);
        expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(ancho);
        for (const campo of page.getByRole("textbox").elements()) {
          expect(campo.getBoundingClientRect().right).toBeLessThanOrEqual(ancho);
        }
        await vista.unmount();
      }
    } finally {
      document.documentElement.style.fontSize = "";
    }
  });
});
