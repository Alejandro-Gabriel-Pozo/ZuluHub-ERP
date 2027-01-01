import { describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-react";
import { violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { ReleerAlVolver } from "./ReleerAlVolver.cliente";
import { SalidaSinCuentaCorriente } from "./SalidaSinCuentaCorriente.cliente";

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
