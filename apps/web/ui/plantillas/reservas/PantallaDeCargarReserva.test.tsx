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
import { avisosDeCargarReserva, type DatosDeCargarReserva } from "./modelo-de-cargar-reserva";
import { PantallaDeCargarReserva } from "./PantallaDeCargarReserva";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => undefined, push: () => undefined }),
  usePathname: () => "/reservas",
}));

/** Los avisos de «Cargar reserva» con su salida (DEC-RES-171) en un celular. Previene: una lista larga de habitaciones que corre la pantalla, o una salida que no se puede tocar ni ver con el teclado. */
const DATOS: DatosDeCargarReserva = {
  hoy: "2026-12-12",
  maximoDeHabitaciones: 3,
  faltaAsignarArmado: false,
  sinCamas: [],
  habitaciones: [],
};
const MUCHAS = [
  ...Array.from({ length: 40 }, (_, i) => String(101 + i)),
  "Departamento Panorámico del Lago",
  "Cabaña-con-vista-al-lago-y-parrilla",
];
const CASOS = [
  {
    caso: "sin camas con muchas habitaciones",
    datos: { ...DATOS, sinCamas: MUCHAS },
    enlace: "Armados",
  },
  {
    caso: "sin armado",
    datos: { ...DATOS, faltaAsignarArmado: true },
    enlace: "Habitaciones",
  },
] as const;

const pintar = (datos: DatosDeCargarReserva, puedeResolver: boolean) =>
  render(
    dentroDelArmazon(
      <PantallaDeCargarReserva
        formulario={null}
        accion={() => Promise.resolve({ error: null })}
        avisarSiYaSeAlojo={() => Promise.resolve(false)}
        avisos={avisosDeCargarReserva(datos, {
          crearReserva: true,
          editarHabitacion: puedeResolver,
          editarArmado: puedeResolver,
        })}
      />,
    ),
  );

describe.each(CASOS)("PantallaDeCargarReserva: $caso", ({ datos, enlace }) => {
  it.each(ANCHOS_Y_LETRAS)(
    "a %i px con letra %i: con permiso entra y su enlace se toca y muestra el foco",
    async (ancho, letra) => {
      await conAnchoYLetra(ancho, letra, async () => {
        await pintar(datos, true);
        const salida = page.getByRole("status").getByRole("link", { name: enlace });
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
        await pintar(datos, false);
        const aviso = page.getByRole("status");
        await expect.element(aviso.getByText(/Pedíselo a alguien/)).toBeVisible();
        expect(aviso.getByRole("link").elements()).toEqual([]);
        sinDesborde(ancho);
        await sinFallasDeAccesibilidad();
      });
    },
  );
});
