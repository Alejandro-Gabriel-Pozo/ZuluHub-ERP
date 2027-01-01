import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import {
  ANCHOS_Y_LETRAS,
  conAnchoYLetra,
  dentroDelArmazon,
  salidaTocableConFoco,
  sinDesborde,
  sinFallasDeAccesibilidad,
} from "../../pruebas/anchos-de-avisos";
import { precioDe } from "./modelo-del-precio";
import { PrecioDeLaHabitacion } from "./PrecioDeLaHabitacion";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => undefined, push: () => undefined }),
  usePathname: () => "/reservas",
}));

/** El precio de una habitación sin tarifa que sirva (DEC-RES-171) en un celular. Previene: un aviso o su salida que corren la pantalla o no se pueden tocar. */
const pintar = (crearTarifa: boolean) => {
  const precio = precioDe(
    {
      noches: [{ noche: "2026-12-12", total: null, regalable: false, conceptos: [] }],
      total: null,
      opciones: { faltaParaLasTarifas: null, tarifas: [], hayConcepto: false },
    },
    { ajustar: false, copiar: false, cortesia: false, abierta: true, crearTarifa },
    {},
  );
  if (precio === null) throw new Error("La prueba necesita un precio.");
  return render(
    dentroDelArmazon(
      <PrecioDeLaHabitacion titulo="Habitación 101" precio={precio} acciones={{}} />,
    ),
  );
};

describe("PrecioDeLaHabitacion: sin tarifa", () => {
  it.each(ANCHOS_Y_LETRAS)(
    "a %i px con letra %i: con permiso entra y el enlace a «Tarifas» se toca y muestra el foco",
    async (ancho, letra) => {
      await conAnchoYLetra(ancho, letra, async () => {
        await pintar(true);
        const salida = page.getByRole("link", { name: "Tarifas" });
        await expect.element(salida).toHaveAttribute("href", "/reservas/tarifas");
        sinDesborde(ancho);
        await salidaTocableConFoco(salida.element());
        await sinFallasDeAccesibilidad();
      });
    },
  );

  it.each(ANCHOS_Y_LETRAS)(
    "a %i px con letra %i: sin permiso entra, dice a quién pedírselo y no hay enlace",
    async (ancho, letra) => {
      await conAnchoYLetra(ancho, letra, async () => {
        await pintar(false);
        await expect.element(page.getByText(/Pedile a alguien con el permiso/)).toBeVisible();
        expect(page.getByRole("main").getByRole("link").elements()).toEqual([]);
        sinDesborde(ancho);
        await sinFallasDeAccesibilidad();
      });
    },
  );
});
