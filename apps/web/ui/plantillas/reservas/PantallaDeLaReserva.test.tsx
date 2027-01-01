import type { ErrorPublico } from "../../../../../src/capacidades/experiencia/respuesta";
import { errorDeCodigo } from "../../../../../src/capacidades/experiencia/respuesta";
import { TOPE_DE_CARACTERES_DEL_MOTIVO_DE_CANCELACION } from "../../../../../src/primitivas/texto/motivo-de-cancelacion-de-estadia";
import { describe, expect, it, vi, type Mock } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import "../../tokens.css";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { ESPERA_ANTES_DE_CONFIRMAR_MS } from "../../patrones/useEsperaTrasElAviso";
import type { AccionesLigadas } from "./AccionesDeLaHabitacion.cliente";
import { armarLaReserva, type DatosDeLaReserva } from "./modelo-de-la-reserva";
import type { OfertasDelPrecio } from "./modelo-del-precio";
import type { OfertasDeLaPantalla } from "./modelo-de-reservas";
import { PantallaDeLaReserva } from "./PantallaDeLaReserva";

/**
 * «Reserva» en Chromium real (maqueta v1, DEC-RES-046): el huésped y una tarjeta por habitación; cada estado muestra SUS botones y solo con el permiso de cada acción; «Registrar entrada», «No se
 * presentó» y «Registrar salida» mandan su acción al tocarlas (un doble toque manda una), «Cancelar» abre una ventana que exige el motivo (el botón que envía sale apagado sin él), respeta el tope de la
 * primitiva y manda el motivo; «Volver» cierra sin enviar; un rechazo del servidor sale con el mensaje general y deja la pantalla como estaba; y todo pasa axe.
 * Previene: un botón que el estado no permite, una cancelación sin motivo, un motivo más largo que el tope y una acción mandada dos veces por un doble toque.
 */
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

const TODAS: Partial<OfertasDeLaPantalla> = {
  registrarEntrada: true,
  registrarSalida: true,
  noSePresento: true,
  cancelarEstadia: true,
  editarEstadia: true,
  crearCliente: true,
  verClientes: true,
};
const habitacion = (h: Partial<DatosDeLaReserva["habitaciones"][number]>) => ({
  id: "e1",
  habitacion: "101",
  estado: "CONFIRMADA" as const,
  tipo: "Estándar Doble",
  armado: "Doble matrimonial",
  cama: null,
  entrada: "2026-12-12",
  salida: "2026-12-15",
  noches: 3,
  adultos: 2,
  menores: 0,
  motivoDeCancelacion: null,
  conCliente: false,
  version: 1,
  habitacionId: "h101",
  titular: "Pérez, Ana",
  telefono: null,
  email: null,
  documentoTipo: "DNI",
  documentoNumero: "30123456",
  armadoId: null,
  camaId: null,
  parteId: null,
  precio: null,
  bloqueosAlEntrar: [],
  ...h,
});
const DATOS: DatosDeLaReserva = {
  id: "r1",
  hoy: "2026-12-12",
  jornada: "2026-12-12",
  numero: 17,
  huesped: {
    titular: "Pérez, Ana",
    documentoTipo: "DNI",
    documentoNumero: "30123456",
    telefono: "+54 9 299 412-3456",
    email: "ana.perez@correo.com",
    nota: "Llegan tarde, después de las 22.",
    yaSeAlojo: false,
  },
  habitaciones: [
    habitacion({}),
    habitacion({ id: "e2", habitacion: "102", estado: "EN_CASA" }),
    habitacion({ id: "e3", habitacion: "103", estado: "FINALIZADA" }),
    habitacion({
      id: "e4",
      habitacion: "201",
      estado: "CANCELADA",
      motivoDeCancelacion: "El huésped avisó que no viaja.",
    }),
    habitacion({ id: "e5", habitacion: "202", estado: "NO_SHOW" }),
  ],
};
const GENERICO = errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA");

type Acciones = Record<
  "entrada" | "salida" | "no_show" | "cancelar" | "deshacer",
  Mock<AccionDeFormulario>
>;
const acciones = (
  resultado: Awaited<ReturnType<AccionDeFormulario>> = { error: null },
): Acciones => ({
  entrada: vi.fn<AccionDeFormulario>(() => Promise.resolve(resultado)),
  salida: vi.fn<AccionDeFormulario>(() => Promise.resolve(resultado)),
  no_show: vi.fn<AccionDeFormulario>(() => Promise.resolve(resultado)),
  cancelar: vi.fn<AccionDeFormulario>(() => Promise.resolve(resultado)),
  deshacer: vi.fn<AccionDeFormulario>(() => Promise.resolve(resultado)),
});
const pantalla = (
  ofertas: Partial<OfertasDeLaPantalla>,
  a: Acciones,
  datos: DatosDeLaReserva = DATOS,
) => {
  const reserva = armarLaReserva(datos, ofertas);
  const ligadas: Record<string, AccionesLigadas> = {};
  for (const t of reserva.habitaciones.tarjetas) {
    ligadas[t.id] = Object.fromEntries(t.botones.map((b) => [b.accion, a[b.accion]]));
  }
  return <PantallaDeLaReserva reserva={reserva} acciones={ligadas} />;
};
const tarjeta = (nombre: string) =>
  page.getByRole("listitem").filter({ hasText: `Habitación ${nombre}` });

/** Toca el botón, espera lo que la ventana recién abierta no deja confirmar (decisión 171) y confirma con doble toque. */
const confirmar = async (habitacionNombre: string, boton: string): Promise<void> => {
  await userEvent.click(tarjeta(habitacionNombre).getByRole("button", { name: boton }));
  const ventana = page.getByRole("dialog");
  await expect.element(ventana).toBeVisible();
  await new Promise((listo) => setTimeout(listo, ESPERA_ANTES_DE_CONFIRMAR_MS + 100));
  await userEvent.dblClick(ventana.getByRole("button", { name: boton }));
};

describe("PantallaDeLaReserva", () => {
  it("muestra el huésped y una tarjeta por habitación con su estado, producto, fechas y personas; en la cancelada, el motivo; sin dinero", async () => {
    await render(pantalla(TODAS, acciones()));
    await expect.element(page.getByRole("heading", { name: "Huésped" })).toBeVisible();
    await expect.element(page.getByText("DNI 30123456")).toBeVisible();
    await expect.element(page.getByText("Llegan tarde, después de las 22.")).toBeVisible();
    await expect
      .element(tarjeta("101").getByText("Estándar Doble · Doble matrimonial"))
      .toBeVisible();
    await expect
      .element(
        tarjeta("101").getByText(
          "Entrada 12/12/2026 · Salida 15/12/2026 · 3 noches · Adultos 2 · Menores 0",
        ),
      )
      .toBeVisible();
    await expect.element(tarjeta("101").getByText("Confirmada")).toBeVisible();
    await expect.element(tarjeta("102").getByText("En la casa")).toBeVisible();
    await expect.element(tarjeta("103").getByText("Finalizada")).toBeVisible();
    await expect.element(tarjeta("201").getByText("Cancelada")).toBeVisible();
    await expect
      .element(tarjeta("201").getByText("Motivo: El huésped avisó que no viaja."))
      .toBeVisible();
    await expect.element(tarjeta("202").getByText("No se presentó")).toBeVisible();
    expect(document.body.textContent).not.toContain("$");
  });

  it("cada estado ofrece SUS botones: confirmada, tres; en la casa, uno; las demás solo se miran", async () => {
    await render(pantalla(TODAS, acciones()));
    const nombres = (n: string) =>
      tarjeta(n)
        .getByRole("button")
        .elements()
        .map((b) => b.textContent);
    expect(nombres("101")).toEqual(["Registrar entrada", "No se presentó", "Cancelar habitación"]);
    expect(nombres("102")).toEqual(["Registrar salida", "Deshacer"]);
    for (const n of ["103", "201", "202"]) expect(nombres(n)).toEqual(["Deshacer"]);
  });

  it("sin permisos no hay ningún botón, y con solo uno sale solo ese", async () => {
    const sin = await render(pantalla({}, acciones()));
    expect(page.getByRole("button").elements()).toEqual([]);
    await sin.unmount();
    await render(pantalla({ noSePresento: true }, acciones()));
    expect(
      page
        .getByRole("button")
        .elements()
        .map((b) => b.textContent),
      // Y «Deshacer» en la que ya quedó como «no se presentó».
    ).toEqual(["No se presentó", "Deshacer"]);
  });

  it("entrada, «no vino» y salida preguntan antes; un doble toque al confirmar manda una", async () => {
    const a = acciones();
    await render(pantalla(TODAS, a));
    for (const [n, boton, accion] of [
      ["101", "Registrar entrada", a.entrada],
      ["101", "No se presentó", a.no_show],
      ["102", "Registrar salida", a.salida],
    ] as const) {
      await confirmar(n, boton);
      await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
      await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
    }
    expect(a.cancelar).not.toHaveBeenCalled();
  });

  it("un doble toque en el botón abre la pregunta y no hace nada", async () => {
    const a = acciones();
    await render(pantalla(TODAS, a));
    await userEvent.dblClick(tarjeta("101").getByRole("button", { name: "Registrar entrada" }));
    await expect
      .element(page.getByText("¿Registrar la entrada de", { exact: false }))
      .toBeVisible();
    expect(a.entrada).not.toHaveBeenCalled();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("«Registrar entrada» en una habitación bloqueada avisa las noches y el motivo, sin HTML, y deja seguir; entra en 360 y 390 px con letra grande", async () => {
    const a = acciones();
    const antes = document.documentElement.style.fontSize;
    await render(
      pantalla(TODAS, a, {
        ...DATOS,
        habitaciones: [
          habitacion({
            bloqueosAlEntrar: [
              { desde: "2026-12-12", hasta: "2026-12-14", motivo: "Pintura <b>fresca</b>." },
              { desde: "2026-12-14", hasta: "2026-12-15", motivo: "" },
            ],
          }),
        ],
      }),
    );
    await userEvent.click(tarjeta("101").getByRole("button", { name: "Registrar entrada" }));
    const ventana = page.getByRole("dialog");
    await expect
      .element(
        ventana.getByText(
          "La habitación está bloqueada del 12/12/2026 al 14/12/2026: Pintura <b>fresca</b>.",
        ),
      )
      .toBeVisible();
    await expect
      .element(ventana.getByText("La habitación está bloqueada del 14/12/2026 al 15/12/2026."))
      .toBeVisible();
    try {
      // 34 px y no 28: con las tipografías del CI la cabecera se salía a 28 y acá no.
      document.documentElement.style.fontSize = "34px";
      for (const ancho of [360, 390]) {
        await page.viewport(ancho, 1800);
        const caja = ventana.element() as HTMLElement;
        expect(caja.scrollWidth, String(ancho)).toBeLessThanOrEqual(caja.clientWidth);
        await expect
          .element(ventana.getByRole("button", { name: "Registrar entrada" }))
          .toBeVisible();
      }
      expect(await violacionesDeAccesibilidad()).toEqual([]);
    } finally {
      document.documentElement.style.fontSize = antes;
      await page.viewport(1280, 800);
    }
    await new Promise((listo) => setTimeout(listo, ESPERA_ANTES_DE_CONFIRMAR_MS + 100));
    await userEvent.dblClick(ventana.getByRole("button", { name: "Registrar entrada" }));
    await vi.waitFor(() => expect(a.entrada).toHaveBeenCalledTimes(1));
  });

  it("con un bloqueo en curso «Registrar entrada» sigue encendido y, al rechazar el servidor, la frase queda una sola vez", async () => {
    const a = acciones();
    const frase =
      "La habitación está bloqueada. Cambiá de habitación, o pedile a un gerente que levante el bloqueo.";
    a.entrada.mockResolvedValue({ error: errorDeCodigo("RESERVAS_HABITACION_BLOQUEADA") });
    await render(
      pantalla(TODAS, a, {
        ...DATOS,
        habitaciones: [
          habitacion({
            bloqueosAlEntrar: [
              {
                desde: "2026-12-12",
                hasta: "2026-12-12",
                horaDesde: "10:00",
                horaHasta: "16:00",
                sinFin: false,
                motivo: "Limpieza",
                estado: "EN_CURSO",
              },
            ],
          }),
        ],
      }),
    );
    await userEvent.click(tarjeta("101").getByRole("button", { name: "Registrar entrada" }));
    const ventana = page.getByRole("dialog");
    const resto = "Termina el 12/12/2026 a las 16:00. Limpieza.";
    await expect.element(ventana.getByText(`${frase} ${resto}`)).toBeVisible();
    await new Promise((listo) => setTimeout(listo, ESPERA_ANTES_DE_CONFIRMAR_MS + 100));
    await userEvent.click(ventana.getByRole("button", { name: "Registrar entrada" }));
    await expect.element(ventana.getByText(frase, { exact: true })).toBeVisible();
    await expect.element(ventana.getByText(resto, { exact: true })).toBeVisible();
    expect(ventana.element().textContent.split(frase)).toHaveLength(2);
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("antes de su fecha la ventana de la entrada ya dice que no es el día y, al rechazar el servidor, la frase queda una sola vez", async () => {
    const a = acciones();
    const frase = "Todavía no es el día de entrada: primero cambiá la fecha con «Reprogramar».";
    a.entrada.mockResolvedValue({ error: errorDeCodigo("RESERVAS_ENTRADA_ANTES_DE_FECHA") });
    await render(
      pantalla(TODAS, a, { ...DATOS, habitaciones: [habitacion({ entrada: "2026-12-14" })] }),
    );
    await userEvent.click(tarjeta("101").getByRole("button", { name: "Registrar entrada" }));
    const ventana = page.getByRole("dialog");
    await expect.element(ventana.getByText(frase, { exact: true })).toBeVisible();
    await new Promise((listo) => setTimeout(listo, ESPERA_ANTES_DE_CONFIRMAR_MS + 100));
    await userEvent.click(ventana.getByRole("button", { name: "Registrar entrada" }));
    await vi.waitFor(() => expect(a.entrada).toHaveBeenCalledTimes(1));
    await expect.element(ventana.getByText(frase, { exact: true })).toBeVisible();
    expect(ventana.element().textContent.split(frase)).toHaveLength(2);
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("«Deshacer» abre su ventana con el motivo, que se puede dejar vacío, y manda lo escrito", async () => {
    const a = acciones();
    await render(pantalla(TODAS, a));
    await userEvent.click(tarjeta("201").getByRole("button", { name: "Deshacer" }));
    const ventana = page.getByRole("dialog");
    await userEvent.fill(ventana.getByRole("textbox", { name: "Motivo" }), "Se canceló la otra");
    await new Promise((listo) => setTimeout(listo, ESPERA_ANTES_DE_CONFIRMAR_MS + 100));
    await userEvent.dblClick(ventana.getByRole("button", { name: "Deshacer" }));
    await vi.waitFor(() => expect(a.deshacer).toHaveBeenCalledTimes(1));
    expect((a.deshacer.mock.calls[0]?.[1] as FormData).get("motivo")).toBe("Se canceló la otra");
  });

  it("«Deshacer» dice qué se deshace; un rechazo conserva el motivo escrito y, si es por la seña, lleva a la cuenta", async () => {
    const a = acciones({ error: errorDeCodigo("RESERVAS_DESHACER_SENA") });
    await render(pantalla({ ...TODAS, verCuenta: true }, a));
    await userEvent.click(tarjeta("201").getByRole("button", { name: "Deshacer" }));
    const ventana = page.getByRole("dialog");
    await expect
      .element(ventana.getByText("¿Deshacer la cancelación de", { exact: false }))
      .toBeVisible();
    await userEvent.fill(ventana.getByRole("textbox", { name: "Motivo" }), "Se canceló la otra");
    await new Promise((listo) => setTimeout(listo, ESPERA_ANTES_DE_CONFIRMAR_MS + 100));
    await userEvent.click(ventana.getByRole("button", { name: "Deshacer" }));
    await expect.element(page.getByText("Primero anulá lo que se hizo con la seña.")).toBeVisible();
    await expect.element(ventana.getByRole("link", { name: "Ver cuenta" })).toBeVisible();
    await expect
      .element(ventana.getByRole("textbox", { name: "Motivo" }))
      .toHaveValue("Se canceló la otra");
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it.each([
    "RESERVAS_DESHACER_CON_FACTURA",
    "RESERVAS_DESHACER_CON_COBRO",
    "RESERVAS_DESHACER_CON_CONSUMOS",
    "RESERVAS_DESHACER_CON_PAGOS",
  ] as const)("el rechazo %s también lleva a la cuenta", async (codigo) => {
    const a = acciones({ error: errorDeCodigo(codigo) });
    await render(pantalla({ ...TODAS, verCuenta: true }, a));
    await userEvent.click(tarjeta("201").getByRole("button", { name: "Deshacer" }));
    const ventana = page.getByRole("dialog");
    await new Promise((listo) => setTimeout(listo, ESPERA_ANTES_DE_CONFIRMAR_MS + 100));
    await userEvent.click(ventana.getByRole("button", { name: "Deshacer" }));
    await expect.element(ventana.getByRole("link", { name: "Ver cuenta" })).toBeVisible();
  });

  it("avisa las noches sin precio junto a «Registrar salida» y no la traba: un doble toque manda una sola", async () => {
    const a = acciones();
    const sinPrecio = (total: string | null): DatosDeLaReserva => ({
      ...DATOS,
      habitaciones: DATOS.habitaciones.map((h) =>
        h.habitacion === "102"
          ? {
              ...h,
              salidaSiSaleHoy: "2026-12-15",
              precio: {
                noches: [{ noche: "2026-12-12", total, regalable: true, conceptos: [] }],
                total,
              },
            }
          : h,
      ),
    });
    const aviso = "El saldo no incluye 1 noche sin precio.";
    const conPrecio = await render(pantalla(TODAS, a, sinPrecio("100.00")));
    expect(tarjeta("102").getByText(aviso).query()).toBeNull();
    await conPrecio.unmount();
    await render(pantalla(TODAS, a, sinPrecio(null)));
    await expect.element(tarjeta("102").getByText(aviso)).toBeVisible();
    expect(tarjeta("101").getByText(aviso).query()).toBeNull();
    await confirmar("102", "Registrar salida");
    await vi.waitFor(() => expect(a.salida).toHaveBeenCalledTimes(1));
  });

  it("con saldo sin cobrar la ventana de la salida avisa, ofrece cobrar y «Registrar la salida igual» (un doble toque manda una); entra en 360 y 390 px con letra grande y pasa axe", async () => {
    const a = acciones();
    const reserva = armarLaReserva(DATOS, TODAS, {
      productos: null,
      clientes: null,
      cobro: { permitida: true, motivo: null },
      cobroEnElPlan: true,
      saldosAlSalir: { e2: { saldo: "1234.50" } },
    });
    const ligadas: Record<string, AccionesLigadas> = {};
    for (const t of reserva.habitaciones.tarjetas) ligadas[t.id] = a;
    await page.viewport(390, 844);
    await render(<PantallaDeLaReserva reserva={reserva} acciones={ligadas} />);
    await userEvent.click(tarjeta("102").getByRole("button", { name: "Registrar salida" }));
    const ventana = page.getByRole("dialog");
    await expect.element(ventana.getByText("Queda un saldo de $ 1.234,50.")).toBeVisible();
    await expect.element(ventana.getByRole("link", { name: "Cobrar ahora" })).toBeVisible();
    const antes = document.documentElement.style.fontSize;
    try {
      for (const letra of ["28px", "34px"]) {
        document.documentElement.style.fontSize = letra;
        for (const ancho of [360, 390]) {
          await page.viewport(ancho, 1800);
          const caja = ventana.element() as HTMLElement;
          expect(caja.scrollWidth, `${letra} ${String(ancho)}`).toBeLessThanOrEqual(
            caja.clientWidth,
          );
          await expect.element(ventana.getByRole("link", { name: "Cobrar ahora" })).toBeVisible();
          await expect
            .element(ventana.getByRole("button", { name: "Registrar la salida igual" }))
            .toBeVisible();
        }
      }
      expect(await violacionesDeAccesibilidad()).toEqual([]);
    } finally {
      document.documentElement.style.fontSize = antes;
      await page.viewport(360, 800);
    }
    await new Promise((listo) => setTimeout(listo, ESPERA_ANTES_DE_CONFIRMAR_MS + 100));
    await userEvent.dblClick(ventana.getByRole("button", { name: "Registrar la salida igual" }));
    await vi.waitFor(() => expect(a.salida).toHaveBeenCalledTimes(1));
  });

  it.each([
    ["con deuda del huésped, debajo de «Cobrar ahora»", true],
    ["solo deuda a cuenta, con «Registrar salida»", false],
  ])(
    "la línea a cuenta %s: entra a 360 px con letra grande y no cambia lo que se confirma",
    async (_, conSaldo) => {
      const a = acciones();
      const reserva = armarLaReserva(DATOS, TODAS, {
        productos: null,
        clientes: null,
        cobro: { permitida: true, motivo: null },
        cobroEnElPlan: true,
        saldosAlSalir: conSaldo ? { e2: { saldo: "1234.50" } } : {},
        aCuentaAlSalir: { e2: { importe: "98765432.10" } },
      });
      const ligadas: Record<string, AccionesLigadas> = {};
      for (const t of reserva.habitaciones.tarjetas) ligadas[t.id] = a;
      await page.viewport(360, 1800);
      await render(<PantallaDeLaReserva reserva={reserva} acciones={ligadas} />);
      await userEvent.click(tarjeta("102").getByRole("button", { name: "Registrar salida" }));
      const ventana = page.getByRole("dialog");
      const confirmar = ventana.getByRole("button", {
        name: conSaldo ? "Registrar la salida igual" : "Registrar salida",
        exact: true,
      });
      await expect.element(ventana.getByText("Facturado a cuenta: pendiente")).toBeVisible();
      const textoDeLaVentana = ventana.element().textContent ?? "";
      const linea = textoDeLaVentana.indexOf("Facturado a cuenta");
      expect(linea).toBeGreaterThan(textoDeLaVentana.indexOf("¿Registrar la salida de"));
      if (conSaldo) expect(linea).toBeGreaterThan(textoDeLaVentana.indexOf("Cobrar ahora"));
      const antes = document.documentElement.style.fontSize;
      try {
        for (const letra of ["28px", "34px"]) {
          document.documentElement.style.fontSize = letra;
          const caja = ventana.element() as HTMLElement;
          expect(caja.scrollWidth, letra).toBeLessThanOrEqual(caja.clientWidth);
          await expect.element(ventana.getByText("$ 98.765.432,10")).toBeVisible();
          await expect.element(confirmar).toBeVisible();
        }
        expect(await violacionesDeAccesibilidad()).toEqual([]);
      } finally {
        document.documentElement.style.fontSize = antes;
      }
      await new Promise((listo) => setTimeout(listo, ESPERA_ANTES_DE_CONFIRMAR_MS + 100));
      await userEvent.dblClick(confirmar);
      await vi.waitFor(() => expect(a.salida).toHaveBeenCalledTimes(1));
      await page.viewport(1280, 800);
    },
  );

  it("si el saldo cambió, dice el importe nuevo con formato y seguir tocando no registra: hay que esperar y tocar aparte", async () => {
    const a = acciones({
      error: {
        codigo: "RESERVAS_SALIDA_SALDO_CAMBIO",
        clave: "reservas.error.salida_saldo_cambio",
        presentacion: "AVISO",
        parametros: { saldo: "14800.00" },
      },
    });
    const reserva = armarLaReserva(DATOS, TODAS, {
      productos: null,
      clientes: null,
      cobro: { permitida: true, motivo: null },
      cobroEnElPlan: true,
      saldosAlSalir: { e2: { saldo: "200.00" } },
    });
    const ligadas: Record<string, AccionesLigadas> = {};
    for (const t of reserva.habitaciones.tarjetas) ligadas[t.id] = a;
    await render(<PantallaDeLaReserva reserva={reserva} acciones={ligadas} />);
    await userEvent.click(tarjeta("102").getByRole("button", { name: "Registrar salida" }));
    const ventana = page.getByRole("dialog");
    const boton = ventana.getByRole("button", { name: "Registrar la salida igual" });
    const pausa = (ms: number) => new Promise((listo) => setTimeout(listo, ms));
    await pausa(ESPERA_ANTES_DE_CONFIRMAR_MS + 100);
    await userEvent.click(boton);
    await expect.element(ventana.getByText(/ahora es \$\s14\.800,00/)).toBeVisible();
    // Juntos duran más que la espera; cada uno queda lejos de ella, para que una máquina lenta no lo deje pasar.
    for (let toque = 0; toque < 6; toque += 1) {
      await userEvent.click(boton);
      await pausa(100);
    }
    expect(a.salida).toHaveBeenCalledTimes(1);
    await pausa(ESPERA_ANTES_DE_CONFIRMAR_MS + 100);
    await userEvent.click(boton);
    await vi.waitFor(() => expect(a.salida).toHaveBeenCalledTimes(2));
  });

  it("un rechazo del servidor sale con el mensaje general y deja la tarjeta como estaba", async () => {
    const a = acciones({ error: GENERICO });
    await render(pantalla(TODAS, a));
    await confirmar("101", "Registrar entrada");
    await expect.element(page.getByText("Esta acción no está permitida")).toBeVisible();
    await expect.element(tarjeta("101").getByText("Confirmada")).toBeVisible();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("«Cancelar» abre la ventana con el motivo: sin motivo no se puede confirmar, el campo respeta el tope y se manda el motivo", async () => {
    const a = acciones();
    await render(pantalla(TODAS, a));
    await userEvent.click(tarjeta("101").getByRole("button", { name: "Cancelar habitación" }));
    const ventana = page.getByRole("dialog", { name: "Cancelar · Habitación 101" });
    await expect.element(ventana).toBeVisible();
    const confirmar = ventana.getByRole("button", { name: "Cancelar habitación", exact: true });
    const motivo = ventana.getByLabelText("Motivo");
    expect(confirmar.element().hasAttribute("disabled")).toBe(true);
    expect(motivo.element().getAttribute("maxlength")).toBe(
      String(TOPE_DE_CARACTERES_DEL_MOTIVO_DE_CANCELACION),
    );
    await userEvent.fill(motivo, "   ");
    expect(confirmar.element().hasAttribute("disabled")).toBe(true);
    await userEvent.fill(motivo, "El huésped avisó que no viaja");
    expect(confirmar.element().hasAttribute("disabled")).toBe(false);
    expect(await violacionesDeAccesibilidad()).toEqual([]);
    await userEvent.click(confirmar);
    await vi.waitFor(() => expect(a.cancelar).toHaveBeenCalledTimes(1));
    const datos = a.cancelar.mock.calls[0]?.[1];
    expect(datos?.get("motivo")).toBe("El huésped avisó que no viaja");
    await expect.element(ventana).not.toBeInTheDocument();
  });

  it("«Volver» cierra la ventana sin mandar nada; un rechazo deja la ventana abierta con el error y lo escrito", async () => {
    const a = acciones();
    await render(pantalla(TODAS, a));
    await userEvent.click(tarjeta("101").getByRole("button", { name: "Cancelar habitación" }));
    const ventana = page.getByRole("dialog", { name: "Cancelar · Habitación 101" });
    await userEvent.fill(ventana.getByLabelText("Motivo"), "No viaja");
    await userEvent.click(ventana.getByRole("button", { name: "Volver" }));
    await expect.element(ventana).not.toBeInTheDocument();
    expect(a.cancelar).not.toHaveBeenCalled();
  });

  it("si el servidor rechaza la cancelación, la ventana sigue abierta con el mensaje general y lo escrito", async () => {
    const a = acciones({ error: GENERICO });
    await render(pantalla(TODAS, a));
    await userEvent.click(tarjeta("101").getByRole("button", { name: "Cancelar habitación" }));
    const ventana = page.getByRole("dialog", { name: "Cancelar · Habitación 101" });
    await userEvent.fill(ventana.getByLabelText("Motivo"), "No viaja");
    await userEvent.click(
      ventana.getByRole("button", { name: "Cancelar habitación", exact: true }),
    );
    await expect.element(ventana.getByText("Esta acción no está permitida")).toBeVisible();
    expect((ventana.getByLabelText("Motivo").element() as HTMLInputElement).value).toBe("No viaja");
  });

  it("pasa axe con todos los botones, y con la ventana abierta", async () => {
    await render(pantalla(TODAS, acciones()));
    expect(await violacionesDeAccesibilidad()).toEqual([]);
    await userEvent.click(tarjeta("101").getByRole("button", { name: "Cancelar habitación" }));
    await expect.element(page.getByRole("dialog")).toBeVisible();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("el precio (DEC-RES-082): cada noche con su importe o «Sin precio» y el total; la habitación sin precio leído no muestra nada; pasa axe", async () => {
    const conPrecio: DatosDeLaReserva = {
      ...DATOS,
      habitaciones: [
        habitacion({
          precio: {
            noches: [
              {
                noche: "2026-12-12",
                total: "70000.00",
                regalable: true,
                conceptos: [{ id: "c1", producto: "Alojamiento", importe: "70000.00" }],
              },
              { noche: "2026-12-13", total: null, regalable: true, conceptos: [] },
              {
                noche: "2026-12-14",
                total: "0.00",
                regalable: false,
                conceptos: [{ id: "c2", producto: null, importe: "0.00" }],
              },
            ],
            total: "70000.00",
          },
        }),
        habitacion({ id: "e2", habitacion: "102", estado: "EN_CASA" }),
      ],
    };
    await render(pantalla(TODAS, acciones(), conPrecio));
    for (const fila of [
      "12/12/2026 $ 70.000,00",
      "13/12/2026 Sin precio",
      "14/12/2026 $ 0,00 · Cortesía",
      "Total parcial $ 70.000,00",
    ]) {
      await expect.element(tarjeta("101").getByRole("row", { name: fila })).toBeVisible();
    }
    expect(tarjeta("102").element().querySelector("table")).toBeNull();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  describe("ajustar, quitar y copiar el precio de una noche", () => {
    const CON_NOCHES: DatosDeLaReserva = {
      ...DATOS,
      habitaciones: [
        habitacion({
          precio: {
            noches: [
              {
                noche: "2026-12-12",
                total: "75000.00",
                regalable: true,
                conceptos: [
                  { id: "c1", producto: "Alojamiento", importe: "70000.00" },
                  { id: "c2", producto: null, importe: "5000.00" },
                ],
              },
              { noche: "2026-12-13", total: null, regalable: true, conceptos: [] },
            ],
            total: "75000.00",
          },
        }),
      ],
    };
    const noche = () => tarjeta("101").getByRole("row", { name: /^12\/12\/2026/ });
    const enviados: FormData[] = [];
    const accion = vi.fn((_: unknown, datos: FormData) => {
      enviados.push(datos);
      return Promise.resolve({ error: null });
    });
    const conPrecios = (ofertas: Partial<OfertasDeLaPantalla & OfertasDelPrecio>) =>
      render(
        <PantallaDeLaReserva
          reserva={armarLaReserva(CON_NOCHES, ofertas)}
          acciones={{}}
          precios={{
            e1: {
              "2026-12-12": { editar: accion, quitar: accion, copiar: accion, cortesia: accion },
              "2026-12-13": { cortesia: accion },
            },
          }}
        />,
      );

    it("de 360 a 1280 px la tabla del precio no sale de la tarjeta", async () => {
      const grande: DatosDeLaReserva = {
        ...CON_NOCHES,
        habitaciones: CON_NOCHES.habitaciones.map((h) => ({
          ...h,
          precio: h.precio === null ? null : { ...h.precio, total: "1304567.89" },
        })),
      };
      const antes = document.body.style.fontFamily;
      try {
        for (const letra of [antes, "'DejaVu Sans', Verdana, sans-serif"]) {
          document.body.style.fontFamily = letra;
          for (const ancho of [360, 390, 768, 1280]) {
            await page.viewport(ancho, 1800);
            const { unmount } = await render(
              <PantallaDeLaReserva
                reserva={armarLaReserva(grande, {
                  ajustarPrecio: true,
                  copiarPrecio: true,
                  darCortesia: true,
                })}
                acciones={{}}
                precios={{
                  e1: {
                    "2026-12-12": {
                      editar: accion,
                      quitar: accion,
                      copiar: accion,
                      cortesia: accion,
                    },
                    "2026-12-13": { cortesia: accion },
                  },
                }}
              />,
            );
            const tabla = tarjeta("101").getByRole("table").element();
            const borde = (tabla.closest("li") as HTMLElement).getBoundingClientRect().right;
            for (const e of [tabla, ...tabla.querySelectorAll("th, td, button")]) {
              expect(e.getBoundingClientRect().right).toBeLessThanOrEqual(borde);
            }
            expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
            expect(tarjeta("101").getByRole("row").elements()).toHaveLength(3);
            const botones = [...tabla.querySelectorAll("button")];
            botones[0]?.focus();
            for (const boton of botones.slice(1)) {
              await userEvent.tab();
              expect(document.activeElement).toBe(boton);
            }
            await unmount();
          }
        }
      } finally {
        document.body.style.fontFamily = antes;
        await page.viewport(390, 844);
      }
    });

    it("a 360 y 390 px con letra de 24 px el importe no se monta sobre la fecha", async () => {
      const antes = document.documentElement.style.fontSize;
      try {
        document.documentElement.style.fontSize = "24px";
        for (const ancho of [360, 390]) {
          await page.viewport(ancho, 1800);
          const { unmount } = await render(
            <PantallaDeLaReserva
              reserva={armarLaReserva(
                {
                  ...CON_NOCHES,
                  habitaciones: CON_NOCHES.habitaciones.map((h) => ({
                    ...h,
                    precio:
                      h.precio === null
                        ? null
                        : {
                            ...h.precio,
                            noches: [
                              {
                                noche: "2026-12-12",
                                total: "0.00",
                                regalable: false,
                                conceptos: [{ id: "c1", producto: null, importe: "0.00" }],
                              },
                              {
                                noche: "2026-12-13",
                                total: "1304567.89",
                                regalable: true,
                                conceptos: [{ id: "c2", producto: null, importe: "1304567.89" }],
                              },
                            ],
                            total: "1304567.89",
                          },
                  })),
                },
                {},
              )}
              acciones={{}}
            />,
          );
          for (const fila of tarjeta("101").element().querySelectorAll("tbody tr, tfoot tr")) {
            // Se mide el TEXTO, no la casilla: la casilla se angosta y el texto se le escapa.
            const delTexto = (elemento: string) => {
              const rango = document.createRange();
              rango.selectNodeContents(fila.querySelector(elemento) as HTMLElement);
              return rango.getBoundingClientRect();
            };
            const fecha = delTexto("th");
            const importe = delTexto("td");
            // O están lado a lado sin tocarse, o el importe quedó entero en el renglón de abajo.
            expect(importe.left >= fecha.right || importe.top >= fecha.bottom).toBe(true);
          }
          expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
          await unmount();
        }
      } finally {
        document.documentElement.style.fontSize = antes;
        await page.viewport(390, 844);
      }
    });

    it("sin permiso no hay botones", async () => {
      await conPrecios({});
      expect(noche().element().querySelector("button")).toBeNull();
    });

    it("con el permiso de copiar solo, aparece solo «Copiar»", async () => {
      await conPrecios({ copiarPrecio: true });
      const botones = [...noche().element().querySelectorAll("button")].map((b) => b.textContent);
      expect(botones).toEqual(["Copiar"]);
    });

    it("«Editar» pide un importe por concepto y el motivo, y manda cada importe por su id; pasa axe", async () => {
      enviados.length = 0;
      await conPrecios({ ajustarPrecio: true, copiarPrecio: true });
      await userEvent.click(noche().getByRole("button", { name: "Editar" }));
      const ventana = page.getByRole("dialog", { name: "Editar · Habitación 101 · 12/12/2026" });
      const guardar = ventana.getByRole("button", { name: "Guardar" });
      await expect.element(guardar).toBeDisabled();
      await expect.element(ventana.getByLabelText("Importe · No disponible")).toBeVisible();
      await userEvent.fill(ventana.getByLabelText("Importe · Alojamiento"), "80000");
      await userEvent.fill(ventana.getByLabelText("Motivo"), "Temporada");
      expect(await violacionesDeAccesibilidad()).toEqual([]);
      await userEvent.click(guardar);
      await expect.element(ventana).not.toBeInTheDocument();
      expect(Object.fromEntries(enviados[0] as FormData)).toEqual({
        "importe-c1": "80000.00",
        "importe-c2": "5000.00",
        motivo: "Temporada",
      });
    });

    it("«Dar una noche de cortesía» sale también en la noche sin precio, solo con su permiso, y manda el motivo; pasa axe", async () => {
      enviados.length = 0;
      await conPrecios({ darCortesia: true });
      const sinPrecio = () => tarjeta("101").getByRole("row", { name: /^13\/12\/2026/ });
      for (const fila of [noche(), sinPrecio()]) {
        const botones = [...fila.element().querySelectorAll("button")].map((b) => b.textContent);
        expect(botones).toEqual(["Dar una noche de cortesía"]);
      }
      await userEvent.click(sinPrecio().getByRole("button", { name: "Dar una noche de cortesía" }));
      const ventana = page.getByRole("dialog", {
        name: "Dar una noche de cortesía · Habitación 101 · 13/12/2026",
      });
      await expect.element(ventana.getByRole("button", { name: "Guardar" })).toBeDisabled();
      await userEvent.fill(ventana.getByLabelText("Motivo"), "Aniversario");
      expect(await violacionesDeAccesibilidad()).toEqual([]);
      await userEvent.dblClick(ventana.getByRole("button", { name: "Guardar" }));
      await expect.element(ventana).not.toBeInTheDocument();
      expect(enviados).toHaveLength(1);
      expect(Object.fromEntries(enviados[0] as FormData)).toEqual({ motivo: "Aniversario" });
    });

    it("«Quitar» exige el motivo y «Copiar» manda sin pedir nada; un doble toque manda una sola vez", async () => {
      enviados.length = 0;
      await conPrecios({ ajustarPrecio: true, copiarPrecio: true });
      await userEvent.click(noche().getByRole("button", { name: "Quitar" }));
      const ventana = page.getByRole("dialog", { name: "Quitar · Habitación 101 · 12/12/2026" });
      await expect.element(ventana.getByRole("button", { name: "Quitar" })).toBeDisabled();
      await userEvent.fill(ventana.getByLabelText("Motivo"), "Error de carga");
      await userEvent.dblClick(ventana.getByRole("button", { name: "Quitar" }));
      await expect.element(ventana).not.toBeInTheDocument();
      expect(enviados).toHaveLength(1);
      await userEvent.click(noche().getByRole("button", { name: "Copiar" }));
      await expect.poll(() => enviados.length).toBe(2);
    });
  });

  describe("«Poner precio» a las noches sin precio", () => {
    const enviados: FormData[] = [];
    const accion = vi.fn((_: unknown, datos: FormData) => {
      enviados.push(datos);
      return Promise.resolve({ error: null });
    });
    // Como el servidor: partes iguales, o que quedaría en $ 0.
    const verElReparto = vi.fn((total: string) =>
      Promise.resolve(
        /[1-9]/.test(total)
          ? ({
              tipo: "REPARTO",
              visto: [{ noche: "2026-12-12", total }],
              noches: [{ fecha: "12/12/2026", importe: "$ 80.000,00" }],
              totalParaMostrar: "$ 80.000,00",
            } as const)
          : ({ tipo: "CERO" } as const),
      ),
    );
    const conOpciones = (
      opciones: NonNullable<
        NonNullable<DatosDeLaReserva["habitaciones"][number]["precio"]>["opciones"]
      >,
    ): DatosDeLaReserva => ({
      ...DATOS,
      habitaciones: [
        habitacion({
          precio: {
            noches: [{ noche: "2026-12-12", total: null, regalable: true, conceptos: [] }],
            total: null,
            opciones,
          },
        }),
      ],
    });
    const RACK = {
      tarifaId: "t1",
      nombre: "Rack",
      noches: [{ noche: "2026-12-12", total: "70000.00" }],
      total: "70000.00",
    };
    const mostrar = (
      datos: DatosDeLaReserva,
      ofertas: Partial<OfertasDeLaPantalla & OfertasDelPrecio>,
    ) =>
      render(
        <PantallaDeLaReserva
          reserva={armarLaReserva(datos, ofertas)}
          acciones={{}}
          poner={{ e1: accion }}
          repartos={{ e1: verElReparto }}
        />,
      );
    const abrir = async () => {
      await userEvent.click(tarjeta("101").getByRole("button", { name: /^Poner precio/ }));
      return page.getByRole("dialog", { name: "Poner precio · Habitación 101" });
    };

    it("con tarifa se ve lo que va a quedar antes de guardar; un doble toque manda una vez; pasa axe", async () => {
      enviados.length = 0;
      await mostrar(
        conOpciones({ faltaParaLasTarifas: null, tarifas: [RACK], hayConcepto: true }),
        { copiarPrecio: true },
      );
      const ventana = await abrir();
      await expect.element(ventana.getByText("$ 70.000,00").first()).toBeVisible();
      // Puede guardar con la tarifa: no se le dice que no tiene permiso.
      expect(ventana.getByText("No tenés permiso", { exact: false }).query()).toBeNull();
      expect(await violacionesDeAccesibilidad()).toEqual([]);
      await userEvent.dblClick(ventana.getByRole("button", { name: "Guardar" }));
      await expect.element(ventana).not.toBeInTheDocument();
      expect(enviados).toHaveLength(1);
      expect(Object.fromEntries(enviados[0] as FormData)).toEqual({ tarifaId: "t1" });
    });

    it("después de la salida pide el motivo: sin él «Guardar» queda apagado, y viaja con el pedido (DEC-RES-123 y 124)", async () => {
      enviados.length = 0;
      const datos = conOpciones({ faltaParaLasTarifas: null, tarifas: [RACK], hayConcepto: true });
      await mostrar(
        {
          ...datos,
          habitaciones: datos.habitaciones.map((h) => ({ ...h, estado: "FINALIZADA" as const })),
        },
        { ajustarPrecio: true },
      );
      const ventana = await abrir();
      const guardar = ventana.getByRole("button", { name: "Guardar" });
      await expect.element(guardar).toBeDisabled();
      await userEvent.fill(ventana.getByLabelText("Motivo"), "Faltaba cargarla");
      await userEvent.click(guardar);
      await expect.element(ventana).not.toBeInTheDocument();
      expect(Object.fromEntries(enviados[0] as FormData)).toEqual({
        tarifaId: "t1",
        motivo: "Faltaba cargarla",
      });
    });

    it("a mano muestra el reparto antes de dejar guardar, y viaja lo que se vio", async () => {
      enviados.length = 0;
      await mostrar(conOpciones({ faltaParaLasTarifas: null, tarifas: [], hayConcepto: true }), {
        ajustarPrecio: true,
      });
      const ventana = await abrir();
      const guardar = ventana.getByRole("button", { name: "Guardar" });
      await expect.element(guardar).toBeDisabled();
      expect(ventana.getByRole("combobox").query()).toBeNull();
      const campo = ventana.getByLabelText("Total de las noches sin precio");
      await userEvent.fill(campo, "0");
      await userEvent.tab();
      await expect
        .element(
          ventana.getByText("Para dejarlo en $ 0 usá «Dar una noche de cortesía».", {
            exact: false,
          }),
        )
        .not.toBeInTheDocument();
      await expect.element(guardar).toBeDisabled();
      await userEvent.fill(campo, "80000");
      await expect.element(ventana.getByText("1 noche")).toBeVisible();
      await expect.element(ventana.getByText("$ 80.000,00").first()).toBeVisible();
      expect(await violacionesDeAccesibilidad()).toEqual([]);
      await userEvent.click(guardar);
      await expect.element(ventana).not.toBeInTheDocument();
      // Sin tarifas no hay selector: viajan el total y el reparto que se vio.
      expect(Object.fromEntries(enviados[0] as FormData)).toEqual({
        total: "80000.00",
        visto: JSON.stringify([{ noche: "2026-12-12", total: "80000.00" }]),
      });
    });

    it("si el rechazo y el reparto dicen lo mismo (otra pestaña ganó), el aviso sale una sola vez", async () => {
      const error = {
        codigo: "FISCAL_VERSION_DESACTUALIZADA",
        clave: "error.fiscal_version_desactualizada",
        presentacion: "AVISO",
      } satisfies ErrorPublico;
      let guardado = false;
      const rechaza = vi.fn(() => {
        guardado = true;
        return Promise.resolve({ error });
      });
      const reparto = vi.fn(() =>
        Promise.resolve(
          guardado
            ? ({ tipo: "ERROR", error } as const)
            : ({
                tipo: "REPARTO",
                noches: [{ fecha: "12/12/2026", importe: "$ 1,00" }],
                totalParaMostrar: "$ 1,00",
                visto: [{ noche: "2026-12-12", total: "1.00" }],
              } as const),
        ),
      );
      await render(
        <PantallaDeLaReserva
          reserva={armarLaReserva(
            conOpciones({ faltaParaLasTarifas: null, tarifas: [], hayConcepto: true }),
            { ajustarPrecio: true },
          )}
          acciones={{}}
          poner={{ e1: rechaza }}
          repartos={{ e1: reparto }}
        />,
      );
      const ventana = await abrir();
      await userEvent.fill(ventana.getByLabelText("Total de las noches sin precio"), "1");
      const guardar = ventana.getByRole("button", { name: "Guardar" });
      await expect.element(guardar).toBeEnabled();
      await userEvent.click(guardar);
      await vi.waitFor(() => expect(reparto).toHaveBeenCalledTimes(2));
      await expect
        .element(ventana.getByText("Los datos cambiaron", { exact: false }))
        .toBeVisible();
      expect(ventana.getByText("Los datos cambiaron", { exact: false }).all()).toHaveLength(1);
    });

    it("si el servidor rechaza, el aviso recibe el foco y queda a la vista", async () => {
      const rechaza = vi.fn(() =>
        Promise.resolve({
          error: {
            codigo: "FISCAL_VERSION_DESACTUALIZADA",
            clave: "error.fiscal_version_desactualizada",
            presentacion: "AVISO",
          } satisfies ErrorPublico,
        }),
      );
      await page.viewport(390, 420);
      try {
        await render(
          <PantallaDeLaReserva
            reserva={armarLaReserva(
              conOpciones({ faltaParaLasTarifas: null, tarifas: [RACK], hayConcepto: true }),
              { copiarPrecio: true },
            )}
            acciones={{}}
            poner={{ e1: rechaza }}
            repartos={{ e1: verElReparto }}
          />,
        );
        const ventana = await abrir();
        await userEvent.click(ventana.getByRole("button", { name: "Guardar" }));
        const aviso = ventana.getByText("Los datos cambiaron", { exact: false });
        await expect.element(aviso).toBeInViewport();
        expect(document.activeElement?.contains(aviso.element())).toBe(true);
      } finally {
        await page.viewport(390, 844);
      }
    });

    it("a 360 px con letra de 24 px ningún importe del reparto se parte", async () => {
      const antes = document.documentElement.style.fontSize;
      try {
        document.documentElement.style.fontSize = "24px";
        await page.viewport(360, 844);
        const caro = {
          ...RACK,
          noches: [{ noche: "2026-12-12", total: "1234567.89" }],
          total: "1234567.89",
        };
        await mostrar(
          conOpciones({ faltaParaLasTarifas: null, tarifas: [caro], hayConcepto: true }),
          { copiarPrecio: true },
        );
        const ventana = await abrir();
        const importes = [...ventana.element().querySelectorAll("dd")];
        expect(importes).toHaveLength(2);
        for (const dd of importes) {
          const rango = document.createRange();
          rango.selectNodeContents(dd);
          // Un solo renglón de texto, dentro de la pantalla.
          expect(new Set([...rango.getClientRects()].map((r) => Math.round(r.top))).size).toBe(1);
          expect(rango.getBoundingClientRect().right).toBeLessThanOrEqual(window.innerWidth);
        }
        // Cada importe, más cerca de su fecha que de la fecha de abajo.
        const filas = [...ventana.element().querySelectorAll("dl > div")];
        const caja = (fila: Element | undefined, que: string) =>
          (fila?.querySelector(que) as HTMLElement).getBoundingClientRect();
        const aSuFecha = caja(filas[0], "dd").top - caja(filas[0], "dt").bottom;
        const aLaSiguiente = caja(filas[1], "dt").top - caja(filas[0], "dd").bottom;
        expect(aSuFecha).toBeLessThan(aLaSiguiente);
      } finally {
        document.documentElement.style.fontSize = antes;
        await page.viewport(390, 844);
      }
    });

    it("con dos habitaciones, cada botón «Poner precio» tiene su propio nombre", async () => {
      const una = conOpciones({ faltaParaLasTarifas: null, tarifas: [RACK], hayConcepto: true });
      const dos: DatosDeLaReserva = {
        ...una,
        habitaciones: [
          ...una.habitaciones,
          ...una.habitaciones.map((h) => ({ ...h, id: "e2", habitacion: "102" })),
        ],
      };
      await render(
        <PantallaDeLaReserva
          reserva={armarLaReserva(dos, { copiarPrecio: true })}
          acciones={{}}
          poner={{ e1: accion, e2: accion }}
          repartos={{ e1: verElReparto, e2: verElReparto }}
        />,
      );
      for (const n of ["101", "102"]) {
        await expect
          .element(page.getByRole("button", { name: `Poner precio Habitación ${n}`, exact: true }))
          .toBeVisible();
      }
    });

    it("sin permiso o sin tarifa no hay botón: dice quién puede", async () => {
      await mostrar(
        conOpciones({
          faltaParaLasTarifas: "estadias.pactar_precio",
          tarifas: [],
          hayConcepto: true,
        }),
        {},
      );
      await expect
        .element(
          page.getByText(
            "No tenés permiso para hacer esto. Pedíselo a alguien con el permiso «Ajustar el precio pactado».",
          ),
        )
        .toBeVisible();
      expect(
        tarjeta("101")
          .getByRole("button", { name: /^Poner precio/ })
          .query(),
      ).toBeNull();
    });

    it("sin tarifa que sirva ni precio a mano, quién carga una tarifa", async () => {
      await mostrar(conOpciones({ faltaParaLasTarifas: null, tarifas: [], hayConcepto: false }), {
        ajustarPrecio: true,
        copiarPrecio: true,
      });
      await expect
        .element(
          page.getByText(
            "No hay una tarifa que sirva para estas noches. Pedile a alguien con el permiso «Crear tarifas» que la cargue.",
          ),
        )
        .toBeVisible();
    });
  });

  describe("huésped con pasaporte sin ficha (DEC-RES-166)", () => {
    const AVISO = /^Con pasaporte la ficha no se crea sola/;
    const CREAR = "Crear cliente a partir de este huésped";
    const conPasaporte = (cambios: Partial<DatosDeLaReserva> = {}): DatosDeLaReserva => ({
      ...DATOS,
      huesped: {
        ...DATOS.huesped,
        yaSeAlojo: false,
        documentoTipo: "PASAPORTE",
        documentoNumero: "AB123456",
      },
      habitaciones: DATOS.habitaciones.map((h) => ({ ...h, conCliente: false })),
      ...cambios,
    });
    const ofertas = { editarEstadia: true, crearCliente: true, verClientes: true };

    it("avisa y ofrece crear el cliente con lo cargado; a 360 px con letra 28 no desborda y pasa axe", async () => {
      document.documentElement.style.fontSize = "28px";
      await page.viewport(360, 2400);
      try {
        await render(
          <PantallaDeLaReserva reserva={armarLaReserva(conPasaporte(), ofertas)} acciones={{}} />,
        );
        await expect.element(page.getByText(AVISO)).toBeVisible();
        const url = new URL(
          page.getByRole("link", { name: CREAR }).element().getAttribute("href") ?? "",
          "https://x.test",
        );
        expect(url.searchParams.get("documentoTipo")).toBe("PASAPORTE");
        expect(url.searchParams.get("rol")).toBe("cliente");
        expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(360);
        expect(await violacionesDeAccesibilidad()).toEqual([]);
      } finally {
        document.documentElement.style.fontSize = "";
        await page.viewport(390, 844);
      }
    });

    it("sin un permiso, el aviso lo nombra y no ofrece crear; con «ya se alojó» salen los dos renglones", () => {
      const sinCrear = armarLaReserva(conPasaporte(), {
        editarEstadia: true,
        verClientes: true,
        crearCliente: false,
      });
      expect(sinCrear.aviso?.texto).toMatch(AVISO);
      expect(sinCrear.aviso?.texto).toContain(
        "pedíselo a alguien con el permiso «Crear clientes y proveedores»",
      );
      expect(sinCrear.aviso?.crearCliente).toBeNull();
      const sinEditar = armarLaReserva(conPasaporte(), {
        editarEstadia: false,
        crearCliente: true,
      });
      expect(sinEditar.aviso?.texto).toContain(
        "Pedíselo a alguien con el permiso «Editar estadías»",
      );
      expect(sinEditar.aviso?.crearCliente).toBeNull();
      const sinVer = armarLaReserva(conPasaporte(), { editarEstadia: true, crearCliente: true });
      expect(sinVer.aviso?.texto).toContain(
        "Pedíselo a alguien con el permiso «Ver clientes y proveedores»",
      );
      expect(sinVer.aviso?.crearCliente).toBeNull();
      const ambos = armarLaReserva(
        conPasaporte({ huesped: { ...conPasaporte().huesped, yaSeAlojo: true } }),
        ofertas,
      );
      expect(ambos.aviso?.texto).toContain("ya se alojó");
      expect(ambos.aviso?.detalle).toMatch(AVISO);
    });

    it("no avisa con ficha que ya tiene el documento, con cliente en todas, sin habitaciones abiertas ni con DNI", () => {
      const sinAviso = (datos: DatosDeLaReserva, extras = {}) =>
        expect(
          armarLaReserva(datos, ofertas, { productos: null, clientes: null, ...extras }).aviso,
        ).toBeNull();
      sinAviso(conPasaporte(), { fichaDelTitular: { id: "p1", nombre: "Ana", activo: true } });
      const todas = conPasaporte().habitaciones;
      sinAviso(conPasaporte({ habitaciones: todas.map((h) => ({ ...h, conCliente: true })) }));
      sinAviso(
        conPasaporte({ habitaciones: todas.map((h) => ({ ...h, estado: "CANCELADA" as const })) }),
      );
      sinAviso(conPasaporte({ huesped: { ...conPasaporte().huesped, documentoTipo: "DNI" } }));
    });
  });

  describe("el documento del titular ya es de una ficha", () => {
    const RECONOCIDO: DatosDeLaReserva = {
      ...DATOS,
      huesped: { ...DATOS.huesped, yaSeAlojo: true },
    };
    const armar = (activo: boolean, editarEstadia = true) =>
      armarLaReserva(
        RECONOCIDO,
        { editarEstadia, crearCliente: true },
        {
          productos: null,
          clientes: null,
          fichaDelTitular: { id: "p1", nombre: "Ana Pérez", activo },
        },
      );
    const CREAR = "Crear cliente a partir de este huésped";

    it("ofrece vincular con esa ficha, pregunta con su nombre y manda una vez; no ofrece crear otra", async () => {
      const accion = vi.fn(() => Promise.resolve({ error: null }));
      await render(
        <PantallaDeLaReserva reserva={armar(true)} acciones={{}} vincularFicha={accion} />,
      );
      expect(page.getByRole("link", { name: CREAR }).query()).toBeNull();
      await userEvent.click(page.getByRole("button", { name: "Vincular cliente" }));
      const ventana = page.getByRole("dialog", { name: "Vincular cliente" });
      await expect
        .element(ventana.getByText("¿Vincular a Ana Pérez? No se puede deshacer."))
        .toBeVisible();
      expect(await violacionesDeAccesibilidad()).toEqual([]);
      await userEvent.dblClick(ventana.getByRole("button", { name: "Vincular cliente" }));
      await expect.element(ventana).not.toBeInTheDocument();
      expect(accion).toHaveBeenCalledTimes(1);
    });

    it("Enter dos veces no vincula: la ventana abre con el foco en el título", async () => {
      const accion = vi.fn(() => Promise.resolve({ error: null }));
      await render(
        <PantallaDeLaReserva reserva={armar(true)} acciones={{}} vincularFicha={accion} />,
      );
      (page.getByRole("button", { name: "Vincular cliente" }).element() as HTMLElement).focus();
      await userEvent.keyboard("{Enter}");
      const ventana = page.getByRole("dialog", { name: "Vincular cliente" });
      await expect
        .element(ventana.getByRole("heading", { name: "Vincular cliente" }))
        .toHaveFocus();
      await userEvent.keyboard("{Enter}");
      await expect.element(ventana).toBeVisible();
      expect(accion).not.toHaveBeenCalled();
    });

    it("con más de una habitación sin cliente las lista; con una sola no", async () => {
      const listadas = async (cuantas: number) => {
        const sinCliente = RECONOCIDO.habitaciones.map((h, i) => ({
          ...h,
          conCliente: i >= cuantas,
        }));
        const vista = await render(
          <PantallaDeLaReserva
            reserva={armarLaReserva(
              { ...RECONOCIDO, habitaciones: sinCliente },
              { editarEstadia: true },
              {
                productos: null,
                clientes: null,
                fichaDelTitular: { id: "p1", nombre: "Ana Pérez", activo: true },
              },
            )}
            acciones={{}}
            vincularFicha={vi.fn(() => Promise.resolve({ error: null }))}
          />,
        );
        await userEvent.click(page.getByRole("button", { name: "Vincular cliente" }));
        const ventana = page.getByRole("dialog", { name: "Vincular cliente" });
        await expect.element(ventana).toBeVisible();
        const items = ventana.element().querySelectorAll("li");
        const textos = [...items].map((li) => li.textContent);
        const lista = ventana.element().querySelector("ul");
        // Sin el margen del navegador: la separa la ventana, como al resto.
        if (lista !== null) expect(getComputedStyle(lista).marginBlock).toBe("0px");
        await vista.unmount();
        return textos;
      };
      expect(await listadas(1)).toEqual([]);
      expect(await listadas(2)).toEqual(["Habitación 101", "Habitación 102"]);
    });

    it("desactivada: dice quién la activa, sin botones", async () => {
      await render(<PantallaDeLaReserva reserva={armar(false)} acciones={{}} />);
      await expect
        .element(
          page.getByText(
            "Esta persona ya tiene una ficha desactivada. Pedile a quien administra los clientes que la active.",
          ),
        )
        .toBeVisible();
      expect(page.getByRole("button", { name: "Vincular cliente" }).query()).toBeNull();
      expect(page.getByRole("link", { name: CREAR }).query()).toBeNull();
    });

    it("sin permiso de editar la estadía no se propone nada", () => {
      expect(armar(true, false).ficha).toBeNull();
    });
  });

  describe("el aviso «Este huésped ya se alojó antes» (DEC-RES-048)", () => {
    const RECURRENTE: DatosDeLaReserva = {
      ...DATOS,
      huesped: { ...DATOS.huesped, yaSeAlojo: true },
    };
    const aviso = () =>
      page.getByRole("status").filter({ hasText: "Este huésped ya se alojó antes" });
    const crear = () => page.getByRole("link", { name: "Crear cliente a partir de este huésped" });

    it("sin huésped recurrente no hay aviso ni enlace", async () => {
      await render(pantalla(TODAS, acciones()));
      expect(document.body.textContent).not.toContain("ya se alojó antes");
      expect(document.body.textContent).not.toContain("Crear cliente");
    });

    it("con huésped recurrente y los permisos, el aviso lleva el enlace a Clientes precargado con la ruta de vuelta; pasa axe", async () => {
      await render(pantalla(TODAS, acciones(), RECURRENTE));
      await expect.element(aviso()).toBeVisible();
      await expect.element(crear()).toBeVisible();
      const url = new URL(crear().element().getAttribute("href") ?? "", "https://x.test");
      expect(url.pathname).toBe("/clientes/nuevo");
      expect(url.searchParams.get("nombre")).toBe("Pérez, Ana");
      expect(url.searchParams.get("telefono")).toBe("+54 9 299 412-3456");
      expect(url.searchParams.get("volver")).toBe("/reservas/vincular-cliente?reservaId=r1");
      expect(await violacionesDeAccesibilidad()).toEqual([]);
    });

    it.each([
      ["sin permiso de editar la estadía", { editarEstadia: false }],
      ["sin permiso de Clientes", { crearCliente: false }],
    ])("%s: el aviso queda y el enlace no se dibuja", async (_caso, cambio) => {
      await render(pantalla({ ...TODAS, ...cambio }, acciones(), RECURRENTE));
      await expect.element(aviso()).toBeVisible();
      expect(document.body.textContent).not.toContain("Crear cliente");
    });

    it("con todas las habitaciones ya vinculadas el enlace no se ofrece", async () => {
      const vinculada: DatosDeLaReserva = {
        ...RECURRENTE,
        habitaciones: RECURRENTE.habitaciones.map((h) => ({ ...h, conCliente: true })),
      };
      await render(pantalla(TODAS, acciones(), vinculada));
      await expect.element(aviso()).toBeVisible();
      expect(document.body.textContent).not.toContain("Crear cliente");
    });
  });
});

describe("«Permite cargar consumos a la habitación»", () => {
  const NOMBRE = "Permite cargar consumos a la habitación";
  const FALTA = "Todavía no se pueden cargar consumos: falta el documento del cliente.";
  const PEDIR =
    "No tenés permiso para hacer esto. Pedíselo a alguien con el permiso «Volver a permitir consumos a la habitación».";
  const datos = (h: Partial<DatosDeLaReserva["habitaciones"][number]>): DatosDeLaReserva => ({
    ...DATOS,
    habitaciones: [habitacion({ estado: "EN_CASA", ...h })],
  });
  const casilla = () => page.getByRole("checkbox", { name: NOMBRE });
  const conConsumos = (
    d: DatosDeLaReserva,
    accion: AccionDeFormulario | undefined,
    ofertas: Partial<OfertasDeLaPantalla> = { editarEstadia: true },
  ) => (
    <PantallaDeLaReserva
      reserva={armarLaReserva(d, ofertas)}
      acciones={{}}
      consumos={accion === undefined ? {} : { e1: accion }}
      motivoDeConsumos={PEDIR}
    />
  );

  it("encendido pero sin ficha dice qué falta; con la ficha completa, no", async () => {
    const accion = vi.fn<AccionDeFormulario>(() => Promise.resolve({ error: null }));
    const sin = await render(
      conConsumos(datos({ permiteConsumos: true, motivoSinConsumos: "SIN_CLIENTE" }), accion),
    );
    await expect.element(casilla()).toBeChecked();
    await expect.element(page.getByText(FALTA)).toBeVisible();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
    await sin.unmount();
    await render(conConsumos(datos({ permiteConsumos: true, motivoSinConsumos: null }), accion));
    await expect.element(page.getByText(FALTA)).not.toBeInTheDocument();
  });

  it("al apagarlo quien no puede volver a prenderlo, se lee a quién pedirlo y el foco no se pierde; un doble toque manda una", async () => {
    let soltar: () => void = () => undefined;
    const accion = vi.fn<AccionDeFormulario>(
      () =>
        new Promise((resolver) => {
          soltar = () => {
            resolver({ error: null });
          };
        }),
    );
    const antes = datos({ permiteConsumos: true });
    const vista = await render(conConsumos(antes, accion));
    await userEvent.dblClick(casilla());
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    soltar();
    // La página vuelve a pedir la ficha: apagado y sin acción para quien no puede prenderlo.
    await vista.rerender(conConsumos(datos({ permiteConsumos: false }), undefined));
    await expect.element(casilla()).toBeDisabled();
    await expect.element(casilla()).not.toBeChecked();
    await expect.element(page.getByText(PEDIR)).toBeVisible();
    await expect.element(casilla()).toHaveAccessibleDescription(PEDIR);
    expect(document.activeElement).not.toBe(document.body);
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("sin documento, la línea lleva a la ficha del cliente; sin permiso para editarlo, dice a quién pedirlo", async () => {
    const d = datos({ permiteConsumos: true, motivoSinConsumos: "SIN_DOCUMENTO", parteId: "c-1" });
    const puede = await render(
      conConsumos(d, undefined, { editarEstadia: true, editarCliente: true }),
    );
    await expect
      .element(page.getByRole("link", { name: FALTA }))
      .toHaveAttribute("href", "/clientes/c-1");
    expect(await violacionesDeAccesibilidad()).toEqual([]);
    await puede.unmount();
    await render(
      <PantallaDeLaReserva
        reserva={armarLaReserva(d, { editarEstadia: true })}
        acciones={{}}
        motivoDeCompletar="Pedilo a quien edita clientes."
      />,
    );
    await expect.element(page.getByText(FALTA)).toBeVisible();
    await expect.element(page.getByRole("link", { name: FALTA })).not.toBeInTheDocument();
    await expect.element(page.getByText("Pedilo a quien edita clientes.")).toBeVisible();
  });
});

describe("«Registrar cobro» en la tarjeta", () => {
  const datos: DatosDeLaReserva = {
    ...DATOS,
    habitaciones: [
      habitacion({ porCobrar: true }),
      habitacion({ id: "e2", habitacion: "102", porCobrar: false }),
    ],
  };
  const con = (cobro: { permitida: boolean; motivo: string | null }) => (
    <PantallaDeLaReserva
      reserva={armarLaReserva(datos, {}, { productos: null, clientes: null, cobro })}
      acciones={{}}
    />
  );

  it("sale solo en la habitación con saldo y lleva a su cobro", async () => {
    await render(con({ permitida: true, motivo: null }));
    await expect
      .element(tarjeta("101").getByRole("link", { name: "Registrar cobro" }))
      .toHaveAttribute("href", expect.stringContaining("/reservas/cobro?estadia=e1"));
    expect(tarjeta("102").getByRole("link", { name: "Registrar cobro" }).query()).toBeNull();
  });

  it("sin permiso sale apagado y dice cuál pedir", async () => {
    await render(con({ permitida: false, motivo: "Pedí el permiso (Registrar cobros)." }));
    await expect
      .element(tarjeta("101").getByRole("button", { name: "Registrar cobro" }))
      .toBeDisabled();
    await expect.element(page.getByText("Pedí el permiso (Registrar cobros).")).toBeVisible();
  });
});

/** La cuenta de las habitaciones que ya no están (DEC-RES-190). Previene: que quede plata sin saldar en una habitación que ya se fue y la ficha no lo diga. */
describe("PantallaDeLaReserva: la cuenta de una habitación finalizada, cancelada o no presentada", () => {
  const FOLIOS = {
    e3: {
      cerrado: false,
      lineas: [
        { tipo: "FALTA_COBRAR", importe: "98765432.10" },
        {
          tipo: "A_CUENTA",
          cliente: "Agencia de Viajes del Sur Sociedad de Responsabilidad Limitada",
          numero: "0001-00000123",
          importe: "98765432.10",
          comprobanteId: "c1",
        },
      ],
    },
    e4: { cerrado: true, lineas: [] },
    e5: { cerrado: false, lineas: [{ tipo: "A_FAVOR", importe: "1500.00" }] },
  } as const;
  const conFolios = () => (
    <PantallaDeLaReserva
      reserva={armarLaReserva(DATOS, TODAS, { productos: null, clientes: null, folios: FOLIOS })}
      acciones={{}}
    />
  );

  it("dice los motivos en la que sigue abierta y «Saldada» en la cerrada; en las demás, nada", async () => {
    await render(conFolios());
    await expect.element(page.getByRole("link", { name: "Ver factura" })).toBeVisible();
    const dice = (habitacion: string) =>
      tarjeta(habitacion).element().textContent.replace(/\s/g, " ");
    expect(dice("103")).toContain("Falta cobrar$ 98.765.432,10");
    expect(dice("103")).toContain("factura 0001-00000123: pendiente");
    expect(dice("103")).not.toContain("Saldada");
    expect(dice("201")).toContain("Saldada");
    expect(dice("202")).toContain("A favor del cliente$ 1.500,00");
    expect(dice("101")).not.toMatch(/Saldada|Falta cobrar/);
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("no repite «Sin precio» en la cuenta y una cancelada que nunca tuvo plata no dice «Saldada»", () => {
    const reserva = armarLaReserva(DATOS, TODAS, {
      productos: null,
      clientes: null,
      folios: {
        e3: { cerrado: false, lineas: [{ tipo: "SIN_PRECIO", noches: 3 }] },
        e4: { cerrado: true, lineas: [], nuncaTuvoPlata: true },
      },
    });
    expect(reserva.habitaciones.tarjetas.map((t) => t.folio)).toEqual([
      null,
      null,
      null,
      null,
      null,
    ]);
  });

  it.each([
    [390, 28],
    [390, 34],
    [360, 28],
    [360, 34],
  ])("a %i px con letra de %i no se sale de la pantalla", async (ancho, letra) => {
    await page.viewport(ancho, 740);
    document.documentElement.style.fontSize = `${String(letra)}px`;
    try {
      await render(conFolios());
      await expect.element(page.getByRole("link", { name: "Ver factura" })).toBeVisible();
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(ancho);
      expect(await violacionesDeAccesibilidad()).toEqual([]);
    } finally {
      document.documentElement.style.fontSize = "";
    }
  });
});
