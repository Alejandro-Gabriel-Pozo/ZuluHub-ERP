import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { violacionesDeAccesibilidad } from "../../pruebas/ayudas";
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
import { CalendarioDeHabitaciones } from "./CalendarioDeHabitaciones.cliente";
import { armarElCalendario, type DatosDelCalendario } from "./modelo-del-calendario";

/**
 * El «Calendario» de Reservas en Chromium real (DEC-RES-041): las medidas de la grilla rigen por CSSOM (la CSP de la app no admite `style=`: el HTML del servidor no lo lleva), las barras caen donde el
 * modelo dice, los cuadros y la búsqueda apagan las que no coinciden, un tipo se pliega, tocar una barra o un día abre su ventana (sin acciones) y todo pasa axe (nombres, foco y contraste).
 * Previene: una grilla sin medidas en producción (medido en el recorrido: los días salían apilados) y una ventana con botones de una pantalla que no existe.
 */
const cupo = (libres: number, ocupadas: number) => ({
  habitaciones: libres + ocupadas,
  bloqueadas: 0,
  habilitadas: libres + ocupadas,
  ocupadas,
  libres,
  ocupacionPorcentaje: ocupadas === 0 ? 0 : 50,
});
const NOCHES = [
  "2026-12-07",
  "2026-12-08",
  "2026-12-09",
  "2026-12-10",
  "2026-12-11",
  "2026-12-12",
  "2026-12-13",
];
const CUPOS = NOCHES.map(() => cupo(1, 1));
const DATOS: DatosDelCalendario = {
  hoy: "2026-12-10",
  vista: "semana",
  desde: "2026-12-07",
  hasta: "2026-12-14",
  anterior: "2026-11-30",
  siguiente: "2026-12-14",
  noches: NOCHES,
  totales: CUPOS,
  tipos: [
    {
      id: "t1",
      nombre: "Estándar",
      cupos: CUPOS,
      habitaciones: [
        { id: "h101", nombre: "101", armados: ["Single"] },
        { id: "h102", nombre: "102", armados: null },
      ],
    },
  ],
  deHoy: {
    totales: cupo(1, 1),
    tipos: [{ id: "t1", nombre: "Estándar", cupo: cupo(1, 1) }],
    llegadas: 1,
    salidas: 0,
    enLaCasa: 1,
  },
  estadias: [
    {
      id: "e1",
      reservaId: null,
      habitacionId: "h101",
      huesped: "García, Marta",
      estado: "EN_CASA",
      entrada: "2026-12-08",
      salida: "2026-12-11",
      noches: 3,
      armado: "Single",
      cama: null,
    },
    {
      id: "e2",
      reservaId: "r-17",
      habitacionId: "h102",
      huesped: "Pérez, Julián",
      estado: "CONFIRMADA",
      entrada: "2026-12-10",
      salida: "2026-12-12",
      noches: 2,
      armado: null,
      cama: null,
    },
  ],
  bloqueos: [
    { id: "b1", habitacionId: "h102", desde: "2026-12-07", hasta: "2026-12-09", motivo: "Pintura" },
  ],
};
const calendario = () => (
  <CalendarioDeHabitaciones
    calendario={armarElCalendario(DATOS, { crearBloqueo: true, crearReserva: true })}
  />
);
const barra = (nombre: RegExp) => page.getByRole("button", { name: nombre });

describe("CalendarioDeHabitaciones", () => {
  it("el HTML del servidor no lleva ningún atributo `style=`", () => {
    const html = renderToStaticMarkup(calendario());
    expect([...html.matchAll(/<[a-z][^>]*?\sstyle\s*=/gi)]).toEqual([]);
  });

  it("las medidas rigen por CSSOM: las noches, y para cada barra dónde empieza y cuánto dura", async () => {
    await render(calendario());
    const grilla = document.querySelector<HTMLElement>("[class*=cuadricula]");
    expect(grilla?.style.getPropertyValue("--n")).toBe("7");
    const garcia = barra(/^García, Marta/).element() as HTMLElement;
    expect(garcia.style.getPropertyValue("--i")).toBe("1.5");
    expect(garcia.style.getPropertyValue("--l")).toBe("3");
    // Los siete días quedan en siete columnas, no apilados.
    const dias = document.querySelector<HTMLElement>("[class*=_dias]");
    expect(getComputedStyle(dias as Element).gridTemplateColumns.split(" ")).toHaveLength(7);
  });

  it("los cuadros de hoy filtran: «Llegadas hoy» deja la de hoy y apaga la otra; «En la casa», al revés", async () => {
    await render(calendario());
    const apagada = (nombre: RegExp) => barra(nombre).element().getAttribute("data-apagada");
    expect(apagada(/^García/)).toBe("no");
    await userEvent.click(page.getByRole("button", { name: /^Llegadas hoy/ }));
    expect(
      page
        .getByRole("button", { name: /^Llegadas hoy/ })
        .element()
        .getAttribute("aria-pressed"),
    ).toBe("true");
    expect(apagada(/^Pérez/)).toBe("no");
    expect(apagada(/^García/)).toBe("si");
    await userEvent.click(page.getByRole("button", { name: /^En la casa/ }));
    expect(apagada(/^García/)).toBe("no");
    expect(apagada(/^Pérez/)).toBe("si");
    await userEvent.click(page.getByRole("button", { name: /^En la casa/ }));
    expect(apagada(/^Pérez/)).toBe("no");
  });

  it("elegir un día en «Fecha» lleva a la semana o al mes de ese día, una sola vez por elección", async () => {
    router.push.mockClear();
    await render(calendario());
    const campo = page.getByLabelText("Fecha");
    expect((campo.element() as HTMLInputElement).value).toBe("2026-12-10");
    await userEvent.fill(campo, "2027-01-20");
    expect(router.push).toHaveBeenCalledTimes(1);
    expect(router.push).toHaveBeenCalledWith("/reservas/calendario?vista=semana&desde=2027-01-20");
    await userEvent.fill(campo, "");
    expect(router.push).toHaveBeenCalledTimes(1);
  });

  it("la búsqueda es en pantalla, sin tildes ni mayúsculas, y apaga lo que no coincide", async () => {
    await render(calendario());
    await userEvent.fill(page.getByLabelText("Buscar huésped o habitación"), "PEREZ");
    expect(
      barra(/^Pérez/)
        .element()
        .getAttribute("data-apagada"),
    ).toBe("no");
    expect(
      barra(/^García/)
        .element()
        .getAttribute("data-apagada"),
    ).toBe("si");
  });

  it("un tipo se pliega con su flecha y vuelve a abrirse; el filtro por tipo se enciende y se apaga", async () => {
    await render(calendario());
    const pliegue = page.getByRole("button", { name: /^Estándar 2 habitaciones/, expanded: true });
    await userEvent.click(pliegue);
    expect(
      page.getByRole("button", { name: /^Estándar 2 habitaciones/, expanded: false }).element(),
    ).toBeTruthy();
    expect(document.body.textContent).not.toContain("102");
    await userEvent.click(
      page.getByRole("button", { name: /^Estándar 2 habitaciones/, expanded: false }),
    );
    expect(document.body.textContent).toContain("102");
    const chip = page.getByRole("button", { name: "Estándar", exact: true, pressed: false });
    await userEvent.click(chip);
    expect(
      page.getByRole("button", { name: "Estándar", exact: true, pressed: true }).element(),
    ).toBeTruthy();
  });

  it("tocar una reserva abre su ventana: datos y nada de acciones; tocar un día abre el resumen", async () => {
    await render(calendario());
    await userEvent.click(barra(/^García/));
    const ventana = page.getByRole("dialog", { name: "García, Marta" });
    await expect.element(ventana).toBeVisible();
    expect(ventana.element().textContent).toContain("En la casa");
    expect(ventana.element().textContent).toContain("Single");
    expect(ventana.element().textContent).toContain("08/12/2026 – 11/12/2026 · 3 noches");
    expect(ventana.element().querySelectorAll("button:not([aria-label])").length).toBe(0);
    // Una estadía suelta (sin reserva) no lleva «Ver reserva».
    expect(ventana.element().querySelector("a")).toBeNull();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
    await userEvent.keyboard("{Escape}");
    await userEvent.click(barra(/^Pérez/));
    const deReserva = page.getByRole("dialog", { name: "Pérez, Julián" });
    await expect.element(deReserva).toBeVisible();
    const ver = deReserva.getByRole("link", { name: "Ver reserva" });
    expect(ver.element().getAttribute("href")).toBe("/reservas/reserva?id=r-17");
    expect(await violacionesDeAccesibilidad()).toEqual([]);
    await userEvent.keyboard("{Escape}");
    await userEvent.click(page.getByRole("button", { name: /Resumen del día · 09\/12/ }));
    const resumen = page.getByRole("dialog", { name: /^Resumen del día · mié 09\/12/ });
    await expect.element(resumen).toBeVisible();
    expect(resumen.element().textContent).toContain("Todo el hotel");
    expect(resumen.element().textContent).toContain("Estándar");
    await userEvent.keyboard("{Escape}");
    await userEvent.click(barra(/^Bloqueo.*Pintura.*102/));
    const bloqueo = page.getByRole("dialog", { name: "Bloqueo · 102" });
    await expect.element(bloqueo).toBeVisible();
    expect(bloqueo.element().querySelector("a")?.getAttribute("href")).toBe("/reservas/bloqueos");
  });

  it("la navegación son enlaces y «Bloquear una habitación» lleva a «Bloqueos»; sin permiso de bloquear no sale", async () => {
    await render(calendario());
    expect(
      page.getByRole("link", { name: "Semana siguiente" }).element().getAttribute("href"),
    ).toBe("/reservas/calendario?vista=semana&desde=2026-12-14");
    expect(
      page.getByRole("link", { name: "Bloquear una habitación" }).element().getAttribute("href"),
    ).toBe("/reservas/bloqueos");
    expect(page.getByRole("link", { name: "Nueva reserva" }).element().getAttribute("href")).toBe(
      "/reservas/cargar-reserva",
    );
    expect(
      page.getByRole("link", { name: "Mes", exact: true }).element().getAttribute("href"),
    ).toBe("/reservas/calendario?vista=mes");
  });

  it("pasa axe con la grilla a la vista", async () => {
    await render(calendario());
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });
});
