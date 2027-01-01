import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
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
    {
      id: "b1",
      habitacionId: "h102",
      desde: "2026-12-07",
      hasta: "2026-12-09",
      horaDesde: null,
      horaHasta: null,
      sinFin: false,
      motivo: "Pintura",
    },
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

const conHora = (
  id: string,
  habitacionId: string,
  desde: string,
  hasta: string,
  horas: readonly [string | null, string | null],
  sinFin = false,
) => ({
  id,
  habitacionId,
  desde,
  hasta,
  horaDesde: horas[0],
  horaHasta: horas[1],
  sinFin,
  motivo: `Motivo ${id}`,
});

const CON_HORAS: DatosDelCalendario = {
  ...DATOS,
  bloqueos: [
    // Dos el mismo día, uno el día en que llega la reserva de la 102, y en el primer y el último día.
    conHora("manana", "h102", "2026-12-07", "2026-12-07", ["08:00", "10:00"]),
    conHora("tarde", "h102", "2026-12-07", "2026-12-07", ["14:00", "16:00"]),
    conHora("llegada", "h102", "2026-12-10", "2026-12-10", ["09:00", "12:00"]),
    conHora("ultimo", "h102", "2026-12-13", "2026-12-13", ["18:00", "23:00"]),
    conHora("noches", "h101", "2026-12-05", "2026-12-09", ["10:00", "16:00"]),
    conHora("abierto", "h101", "2026-12-11", "9999-12-31", [null, null], true),
  ],
};

const conHoras = (datos: Partial<DatosDelCalendario> = {}) => (
  <CalendarioDeHabitaciones calendario={armarElCalendario({ ...CON_HORAS, ...datos }, {})} />
);
/** El comienzo que cada barra dice a quien la escucha: el motivo no va escrito en las que llevan hora. */
const COMIENZO = {
  manana: "07/12/2026 08:00",
  tarde: "07/12/2026 14:00",
  llegada: "10/12/2026 09:00",
  ultimo: "13/12/2026 18:00",
  noches: "05/12/2026 10:00",
  abierto: "11/12/2026 · Sin",
} as const;
const deBloqueo = (id: keyof typeof COMIENZO) =>
  [...document.querySelectorAll<HTMLButtonElement>("button[data-bloqueo]")].find((b) =>
    b.textContent.includes(COMIENZO[id]),
  );
const delDia = () => [...document.querySelectorAll<HTMLElement>("button[data-del-dia=si]")];
/** El texto se ve entero: ni cortado con puntos suspensivos ni fuera de la barra. */
const entero = (linea: Element) => linea.scrollWidth <= linea.clientWidth;

/**
 * La grilla no se sale de la pantalla y cada barra queda dentro de su fila (con los 6 px que las inclinadas se asoman a los costados). No se mide el ancho de la PÁGINA: con letra de 34 la corre
 * el campo «Fecha» de la navegación, que no es de los bloqueos.
 */
const cadaUnoEnSuLugar = (ancho: number) => {
  const grilla = document.querySelector("[role=region]") as HTMLElement;
  expect(grilla.getBoundingClientRect().right).toBeLessThanOrEqual(ancho);
  for (const b of document.querySelectorAll("button[data-bloqueo]")) {
    const barra = b.getBoundingClientRect();
    const fila = (b.parentElement as HTMLElement).getBoundingClientRect();
    expect(barra.top).toBeGreaterThanOrEqual(fila.top - 1);
    expect(barra.bottom).toBeLessThanOrEqual(fila.bottom + 1);
    expect(barra.left).toBeGreaterThanOrEqual(fila.left - 7);
    expect(barra.right).toBeLessThanOrEqual(fila.right + 7);
  }
};

describe("bloqueos con hora o sin fin en la grilla", () => {
  afterEach(async () => {
    document.documentElement.style.fontSize = "";
    await page.viewport(1280, 720);
  });

  describe.each([360, 390])("a %i px", (ancho) => {
    it.each([16, 28, 34])(
      "con letra de %i px las horas se ven enteras y cada barra se toca por separado",
      async (letra) => {
        await page.viewport(ancho, 844);
        document.documentElement.style.fontSize = `${String(letra)}px`;
        await render(conHoras());
        cadaUnoEnSuLugar(ancho);
        expect(delDia()).toHaveLength(4);
        for (const b of delDia()) {
          for (const linea of b.querySelectorAll("[class*=linea]")) {
            expect(entero(linea)).toBe(true);
          }
        }
        expect(entero(deBloqueo("noches")?.querySelector("[class*=linea-dos]") as Element)).toBe(
          true,
        );
        const barras = [...document.querySelectorAll<HTMLElement>("button[data-bloqueo]")];
        const cajas = barras.map((b) => b.getBoundingClientRect());
        for (const [i, a] of cajas.entries()) {
          expect(a.height).toBeGreaterThanOrEqual(48);
          expect(a.width).toBeGreaterThanOrEqual(48);
          for (const b of cajas.slice(i + 1)) {
            const seTapan =
              a.left < b.right - 1 &&
              b.left < a.right - 1 &&
              a.top < b.bottom - 1 &&
              b.top < a.bottom - 1;
            expect(seTapan).toBe(false);
          }
        }
        expect(await violacionesDeAccesibilidad()).toEqual([]);
      },
    );

    it.each([16, 28, 34])("en el mes, con letra de %i px, queda el ícono; axe", async (letra) => {
      await page.viewport(ancho, 844);
      document.documentElement.style.fontSize = `${String(letra)}px`;
      await render(conHoras({ vista: "mes" }));
      cadaUnoEnSuLugar(ancho);
      for (const b of delDia()) {
        expect(getComputedStyle(b.querySelector("svg") as Element).display).not.toBe("none");
        // 3rem de columna, menos el redondeo de subpíxel de la grilla.
        expect(b.getBoundingClientRect().width).toBeGreaterThanOrEqual(47.9);
      }
      expect(await violacionesDeAccesibilidad()).toEqual([]);
    });
  });

  it("sin reservas en la fila, las franjas empiezan arriba: no queda un renglón vacío", async () => {
    await render(conHoras({ estadias: [] }));
    const primera = deBloqueo("manana") as HTMLButtonElement;
    const pista = primera.parentElement as HTMLElement;
    const barras = [...pista.querySelectorAll("button[data-bloqueo]")];
    const fondo = Math.max(...barras.map((b) => b.getBoundingClientRect().bottom));
    expect(primera.getBoundingClientRect().top - pista.getBoundingClientRect().top).toBeLessThan(8);
    expect(pista.getBoundingClientRect().bottom - fondo).toBeLessThan(8);
  });

  it("cada uno abre SU ventana, con comienzo y fin o «Sin fecha de fin»", async () => {
    await render(conHoras());
    for (const [id, linea] of [
      ["manana", "07/12/2026 08:00 – 07/12/2026 10:00"],
      ["tarde", "07/12/2026 14:00 – 07/12/2026 16:00"],
      ["llegada", "10/12/2026 09:00 – 10/12/2026 12:00"],
      ["noches", "05/12/2026 10:00 – 09/12/2026 16:00"],
      ["abierto", "11/12/2026 · Sin fecha de fin"],
    ] as const) {
      await userEvent.click(deBloqueo(id) as HTMLButtonElement);
      const ventana = page.getByRole("dialog");
      await expect.element(ventana).toBeVisible();
      expect(ventana.element().textContent).toContain(`Motivo ${id}`);
      expect(ventana.element().textContent).toContain(linea);
      await userEvent.keyboard("{Escape}");
    }
    await userEvent.click(barra(/^Pérez/));
    await expect.element(page.getByRole("dialog", { name: "Pérez, Julián" })).toBeVisible();
  });

  it("con teclado el foco recorre los de una habitación por hora de comienzo y se ve", async () => {
    await render(conHoras());
    const primero = deBloqueo("manana") as HTMLButtonElement;
    primero.focus();
    await userEvent.tab();
    await userEvent.tab({ shift: true });
    expect(document.activeElement).toBe(primero);
    expect(getComputedStyle(primero).boxShadow).not.toBe("none");
    for (const id of ["tarde", "llegada", "ultimo"] as const) {
      await userEvent.tab();
      expect(document.activeElement).toBe(deBloqueo(id));
    }
  });

  it("sin los bloqueos leídos (sin `bloqueos.ver`) no hay ni barra ni horas en el HTML", () => {
    const html = renderToStaticMarkup(conHoras({ bloqueos: null }));
    expect(html).not.toContain("data-bloqueo");
    expect(html).not.toContain("16:00");
    expect(html).not.toContain("Sin fecha de fin");
  });
});
