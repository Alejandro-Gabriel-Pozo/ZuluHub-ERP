import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { accionesDelServidor, CAJA_ABIERTA, PERMISOS_TODOS } from "./ayudas-de-pruebas";
import { PantallaDeCaja } from "./PantallaDeCaja";

const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

/** La caja que abrió otra persona, sin el permiso de cerrarla (DEC-CAJ-173, DEC-PAN-138): el botón sale apagado y dice a quién pedírselo. Que el servidor lo rechace se prueba en la base. */
const MOTIVO =
  "No tenés permiso para hacer esto. Pedíselo a alguien con el permiso «Cerrar la caja que abrió otra persona».";

const pantalla = (bloqueado: boolean) => (
  <PantallaDeCaja
    cajas={[
      {
        caja: CAJA_ABIERTA,
        conteo: null,
        errorDelConteo: null,
        bloqueos: { cerrar: bloqueado ? { motivo: MOTIVO } : null, cancelarCierre: null },
      },
    ]}
    permisos={PERMISOS_TODOS}
    acciones={accionesDelServidor().acciones}
    largoMaximoDelTexto={30}
  />
);

describe("caja abierta por otra persona", () => {
  it("sin el permiso: «Cerrar caja» apagado con el motivo, y es accesible", async () => {
    await render(pantalla(true));
    await expect.element(page.getByRole("button", { name: "Cerrar caja" })).toBeDisabled();
    await expect.element(page.getByText(MOTIVO)).toBeVisible();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("con el permiso (o la caja propia) se puede, sin ningún aviso", async () => {
    await render(pantalla(false));
    await expect.element(page.getByRole("button", { name: "Cerrar caja" })).toBeEnabled();
    await expect.element(page.getByText(MOTIVO)).not.toBeInTheDocument();
  });
});
