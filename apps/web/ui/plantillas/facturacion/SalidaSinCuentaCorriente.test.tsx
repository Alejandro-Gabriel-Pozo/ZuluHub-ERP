import { describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-react";
import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import { Aviso } from "../../componentes/Aviso";
import {
  ANCHOS_Y_LETRAS,
  conAnchoYLetra,
  dentroDelArmazon,
  salidaTocableConFoco,
  sinDesborde,
  sinFallasDeAccesibilidad,
} from "../../pruebas/anchos-de-avisos";
import { violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { ReleerAlVolver } from "./ReleerAlVolver.cliente";
import {
  SalidaSinCuentaCorriente,
  type SalidaParaHabilitar,
} from "./SalidaSinCuentaCorriente.cliente";

/**
 * La salida de «este cliente no tiene cuenta corriente» (DEC-RES-171): el enlace abre aparte con el cliente puesto y, al volver a la pestaña, se le vuelve a preguntar al servidor. Previene: habilitarla,
 * volver, seguir viendo el aviso viejo y emitir sin cargar la deuda.
 */
const router = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

describe("SalidaSinCuentaCorriente", () => {
  it("con permiso: enlace aparte con el cliente", async () => {
    await render(
      <SalidaSinCuentaCorriente
        salida={{ href: "/caja/cuenta-corriente/habilitar", texto: "Habilitar cuenta corriente" }}
        clienteId="c-1"
      />,
    );
    const enlace = page.getByRole("link", { name: "Habilitar cuenta corriente" });
    await expect
      .element(enlace)
      .toHaveAttribute("href", "/caja/cuenta-corriente/habilitar?cliente=c-1");
    await expect.element(enlace).toHaveAttribute("target", "_blank");
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("sin permiso: dice a quién pedírselo y no ofrece el enlace", async () => {
    await render(
      <SalidaSinCuentaCorriente salida={{ pedir: "Pedíselo a alguien." }} clienteId="c-1" />,
    );
    await expect.element(page.getByText("Pedíselo a alguien.")).toBeVisible();
    expect(page.getByRole("link").elements()).toEqual([]);
  });

  it("al volver a la pestaña se releen los datos; fuera de la pantalla ya no", async () => {
    const vista = await render(<ReleerAlVolver />);
    expect(router.refresh).not.toHaveBeenCalled();
    window.dispatchEvent(new Event("focus"));
    expect(router.refresh).toHaveBeenCalledTimes(1);
    await vista.unmount();
    window.dispatchEvent(new Event("focus"));
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });
});

// Dentro del aviso, como la dibuja «Emitir factura».
describe("SalidaSinCuentaCorriente: sin cuenta corriente, en un celular", () => {
  const pintar = (salida: SalidaParaHabilitar) =>
    render(
      dentroDelArmazon(
        <Aviso tono="aviso" accion={<SalidaSinCuentaCorriente salida={salida} clienteId="c-1" />}>
          {texto({}, "fiscal.pantalla.emitir_sin_cuenta_corriente")}
        </Aviso>,
      ),
    );

  it.each(ANCHOS_Y_LETRAS)(
    "a %i px con letra %i: con permiso entra y el enlace se toca y muestra el foco",
    async (ancho, letra) => {
      await conAnchoYLetra(ancho, letra, async () => {
        await pintar({
          href: "/caja/cuenta-corriente/habilitar",
          texto: "Habilitar cuenta corriente",
        });
        const salida = page.getByRole("link", { name: "Habilitar cuenta corriente" });
        await expect.element(salida).toBeVisible();
        sinDesborde(ancho);
        await salidaTocableConFoco(salida.element());
        await sinFallasDeAccesibilidad();
      });
    },
  );

  it.each(ANCHOS_Y_LETRAS)(
    "a %i px con letra %i: sin permiso entra y dice a quién pedírselo",
    async (ancho, letra) => {
      await conAnchoYLetra(ancho, letra, async () => {
        const pedir = "Pedíselo a alguien con el permiso «Habilitar cuenta corriente».";
        await pintar({ pedir });
        await expect.element(page.getByText(pedir)).toBeVisible();
        expect(page.getByRole("status").getByRole("link").elements()).toEqual([]);
        sinDesborde(ancho);
        await sinFallasDeAccesibilidad();
      });
    },
  );
});
