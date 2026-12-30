import { errorDeCodigo } from "../../../../../src/capacidades/experiencia/respuesta";
import { describe, expect, it, vi, type Mock } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { armarLaReserva, type DatosDeLaReserva } from "./modelo-de-la-reserva";
import type { OfertasDeLaPantalla } from "./modelo-de-reservas";
import { PantallaDeLaReserva } from "./PantallaDeLaReserva";
import type { AccionesDeModificar } from "./VentanasDeModificarLaHabitacion.cliente";

/**
 * Modificar una habitación desde «Reserva» en Chromium real (DEC-RES-049): «Editar», «Reprogramar», «Cambiar producto» y «Vincular cliente», cada uno con SU permiso y en su ventana; un doble toque en
 * «Guardar» manda UNA vez; la versión vieja (otra pestaña guardó antes) sale con «Los datos cambiaron mientras los mirabas…» y la ventana sigue abierta con lo escrito; con el huésped en la casa la entrada
 * sale apagada y no viaja; vincular pide confirmar antes de mandar («Volver» vuelve sin mandar); y todo pasa axe.
 * Previene: un doble envío, una pestaña vieja que no se entera, una entrada movida con el huésped adentro y un vínculo irreversible con un solo toque.
 */
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

const TODO: Partial<OfertasDeLaPantalla> = { editarEstadia: true, reprogramarEstadia: true };
const H101 = "h101";
const habitacion = (h: Partial<DatosDeLaReserva["habitaciones"][number]>) => ({
  id: "e1",
  habitacion: "101",
  estado: "CONFIRMADA" as const,
  tipo: "Estándar Doble",
  armado: "Doble twin",
  cama: null,
  entrada: "2026-12-14",
  salida: "2026-12-16",
  noches: 2,
  adultos: 2,
  menores: 0,
  motivoDeCancelacion: null,
  conCliente: false,
  version: 3,
  habitacionId: H101,
  titular: "Pérez, Ana",
  telefono: "+54 9 299 412-3456",
  email: null,
  documentoTipo: "DNI",
  documentoNumero: "30123456",
  armadoId: "arm-twin",
  camaId: null,
  parteId: null,
  precio: null,
  ...h,
});
const DATOS: DatosDeLaReserva = {
  id: "r1",
  hoy: "2026-12-13",
  jornada: "2026-12-13",
  numero: 17,
  huesped: {
    titular: "Pérez, Ana",
    documentoTipo: "DNI",
    documentoNumero: "30123456",
    telefono: "+54 9 299 412-3456",
    email: null,
    nota: null,
    yaSeAlojo: false,
  },
  habitaciones: [
    habitacion({}),
    habitacion({ id: "e2", habitacion: "102", estado: "EN_CASA", entrada: "2026-12-12" }),
    habitacion({ id: "e3", habitacion: "103", estado: "FINALIZADA" }),
  ],
};
const EXTRAS = {
  productos: [
    {
      id: H101,
      nombre: "101",
      tipo: "Estándar Doble",
      productos: [
        {
          id: "arm-matri",
          nombre: "Doble matrimonial",
          plazas: 2,
          camas: [{ id: "cama-m", nombre: "Matrimonial", descripcion: "1 cama de dos plazas" }],
        },
        {
          id: "arm-twin",
          nombre: "Doble twin",
          plazas: 2,
          camas: [
            { id: "cama-t", nombre: "Twin", descripcion: "2 camas de una plaza" },
            { id: "cama-s", nombre: "Dos singles", descripcion: "2 camas separadas" },
          ],
        },
      ],
    },
  ],
  clientes: [{ id: "p1", nombre: "Agencia Patagonia Tur SRL", activo: true }],
};
const VERSION_VIEJA = errorDeCodigo("FISCAL_VERSION_DESACTUALIZADA");

type Mocks = Record<"editar" | "reprogramar" | "producto" | "cliente", Mock<AccionDeFormulario>>;
const mocks = (resultado: Awaited<ReturnType<AccionDeFormulario>> = { error: null }): Mocks => {
  // Tarda un poco: un segundo toque llega mientras el primero corre (el doble clic real).
  const lenta = () =>
    vi.fn<AccionDeFormulario>(
      () => new Promise((listo) => setTimeout(() => listo(resultado), 150)),
    );
  return { editar: lenta(), reprogramar: lenta(), producto: lenta(), cliente: lenta() };
};
const pantalla = (ofertas: Partial<OfertasDeLaPantalla>, m: Mocks) => {
  const reserva = armarLaReserva(DATOS, ofertas, EXTRAS);
  const modificar: Record<string, AccionesDeModificar> = {};
  for (const t of reserva.habitaciones.tarjetas) {
    modificar[t.id] = {
      ...(t.modificar.editar === null ? {} : { editar: m.editar }),
      ...(t.modificar.reprogramar === null ? {} : { reprogramar: m.reprogramar }),
      ...(t.modificar.producto === null ? {} : { producto: m.producto }),
      ...(t.modificar.cliente === null ? {} : { cliente: m.cliente }),
    };
  }
  return <PantallaDeLaReserva reserva={reserva} acciones={{}} modificar={modificar} />;
};
const tarjeta = (nombre: string) =>
  page.getByRole("listitem").filter({ hasText: `Habitación ${nombre}` });
const botones = (nombre: string) =>
  tarjeta(nombre)
    .getByRole("button")
    .elements()
    .map((b) => b.textContent);

describe("modificar una habitación (DEC-RES-049)", () => {
  it("la habitación abierta ofrece los cuatro; la finalizada, ninguno; cada uno solo con su permiso", async () => {
    const todo = await render(pantalla(TODO, mocks()));
    expect(botones("101")).toEqual([
      "Editar",
      "Reprogramar",
      "Cambiar producto",
      "Vincular cliente",
    ]);
    expect(botones("103")).toEqual([]);
    expect(await violacionesDeAccesibilidad()).toEqual([]);
    await todo.unmount();
    const soloReprogramar = await render(pantalla({ reprogramarEstadia: true }, mocks()));
    expect(botones("101")).toEqual(["Reprogramar"]);
    await soloReprogramar.unmount();
    await render(pantalla({}, mocks()));
    expect(page.getByRole("button").elements()).toEqual([]);
  });

  it("«Editar»: trae los datos de la habitación, un doble toque en «Guardar» manda UNA vez con lo escrito y sin importe", async () => {
    const m = mocks();
    await render(pantalla(TODO, m));
    await userEvent.click(tarjeta("101").getByRole("button", { name: "Editar" }));
    const ventana = page.getByRole("dialog", { name: "Editar · Habitación 101" });
    await expect.element(ventana).toBeVisible();
    const titular = ventana.getByLabelText("Titular");
    expect((titular.element() as HTMLInputElement).value).toBe("Pérez, Ana");
    await userEvent.fill(titular, "Gómez, Luis");
    await userEvent.fill(ventana.getByLabelText("Adultos"), "1");
    expect(await violacionesDeAccesibilidad()).toEqual([]);
    await userEvent.dblClick(ventana.getByRole("button", { name: "Guardar" }));
    await vi.waitFor(() => expect(m.editar).toHaveBeenCalledTimes(1));
    await expect.element(ventana).not.toBeInTheDocument();
    expect(m.editar).toHaveBeenCalledTimes(1);
    const datos = m.editar.mock.calls[0]?.[1];
    expect(datos?.get("titular")).toBe("Gómez, Luis");
    expect(datos?.get("adultos")).toBe("1");
    expect(datos?.get("documentoTipo")).toBe("DNI");
    expect([...(datos?.keys() ?? [])]).not.toContain("importePactado");
  });

  it("otra pestaña guardó antes: la ventana sigue abierta con «Los datos cambiaron mientras los mirabas…» y lo escrito", async () => {
    const m = mocks({ error: VERSION_VIEJA });
    await render(pantalla(TODO, m));
    await userEvent.click(tarjeta("101").getByRole("button", { name: "Editar" }));
    const ventana = page.getByRole("dialog", { name: "Editar · Habitación 101" });
    await userEvent.fill(ventana.getByLabelText("Titular"), "Gómez, Luis");
    await userEvent.click(ventana.getByRole("button", { name: "Guardar" }));
    await expect
      .element(
        ventana.getByText(
          "Los datos cambiaron mientras los mirabas. Actualizá la pantalla e intentá de nuevo.",
        ),
      )
      .toBeVisible();
    expect((ventana.getByLabelText("Titular").element() as HTMLInputElement).value).toBe(
      "Gómez, Luis",
    );
  });

  it("«Reprogramar»: la línea de noches sigue a las fechas y se mandan la entrada y la salida; sin noches no se puede guardar", async () => {
    const m = mocks();
    await render(pantalla(TODO, m));
    await userEvent.click(tarjeta("101").getByRole("button", { name: "Reprogramar" }));
    const ventana = page.getByRole("dialog", { name: "Reprogramar · Habitación 101" });
    await expect.element(ventana.getByText("2 noches")).toBeVisible();
    await userEvent.fill(ventana.getByLabelText("Salida"), "2026-12-14");
    expect(
      ventana.getByRole("button", { name: "Guardar" }).element().hasAttribute("disabled"),
    ).toBe(true);
    await userEvent.fill(ventana.getByLabelText("Salida"), "2026-12-19");
    await expect.element(ventana.getByText("5 noches")).toBeVisible();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
    await userEvent.click(ventana.getByRole("button", { name: "Guardar" }));
    await vi.waitFor(() => expect(m.reprogramar).toHaveBeenCalledTimes(1));
    const datos = m.reprogramar.mock.calls[0]?.[1];
    expect(datos?.get("entrada")).toBe("2026-12-14");
    expect(datos?.get("salida")).toBe("2026-12-19");
    expect([...(datos?.keys() ?? [])]).not.toContain("habitacionId");
  });

  it("«Reprogramar» con el huésped en la casa: la entrada sale apagada y NO viaja (el servidor la conserva)", async () => {
    const m = mocks();
    await render(pantalla(TODO, m));
    await userEvent.click(tarjeta("102").getByRole("button", { name: "Reprogramar" }));
    const ventana = page.getByRole("dialog", { name: "Reprogramar · Habitación 102" });
    expect(ventana.getByLabelText("Entrada").element().hasAttribute("disabled")).toBe(true);
    await userEvent.fill(ventana.getByLabelText("Salida"), "2026-12-18");
    await userEvent.click(ventana.getByRole("button", { name: "Guardar" }));
    await vi.waitFor(() => expect(m.reprogramar).toHaveBeenCalledTimes(1));
    const datos = m.reprogramar.mock.calls[0]?.[1];
    expect(datos?.has("entrada")).toBe(false);
    expect(datos?.get("salida")).toBe("2026-12-18");
  });

  it("«Cambiar producto»: con varias camas hay que elegir una; al pasar a un producto de una sola cama, se completa y no viaja", async () => {
    const m = mocks();
    await render(pantalla(TODO, m));
    await userEvent.click(tarjeta("101").getByRole("button", { name: "Cambiar producto" }));
    const ventana = page.getByRole("dialog", { name: "Cambiar producto · Habitación 101" });
    const guardar = ventana.getByRole("button", { name: "Guardar" });
    expect(guardar.element().hasAttribute("disabled")).toBe(true);
    await userEvent.selectOptions(ventana.getByLabelText("Cama"), "cama-s");
    expect(guardar.element().hasAttribute("disabled")).toBe(false);
    await userEvent.selectOptions(ventana.getByLabelText("Producto"), "arm-matri");
    expect(ventana.getByLabelText("Cama").element().hasAttribute("disabled")).toBe(true);
    expect(await violacionesDeAccesibilidad()).toEqual([]);
    await userEvent.click(guardar);
    await vi.waitFor(() => expect(m.producto).toHaveBeenCalledTimes(1));
    const datos = m.producto.mock.calls[0]?.[1];
    expect(datos?.get("armadoId")).toBe("arm-matri");
    expect(datos?.has("camaId")).toBe(false);
  });

  it("«Vincular cliente»: «Guardar» pide confirmar sin mandar; «Volver» vuelve al paso anterior; «Vincular cliente» manda una vez", async () => {
    const m = mocks();
    await render(pantalla(TODO, m));
    await userEvent.click(tarjeta("101").getByRole("button", { name: "Vincular cliente" }));
    const ventana = page.getByRole("dialog", { name: "Vincular cliente · Habitación 101" });
    const guardar = ventana.getByRole("button", { name: "Guardar" });
    expect(guardar.element().hasAttribute("disabled")).toBe(true);
    await userEvent.selectOptions(ventana.getByLabelText("Cliente"), "p1");
    await userEvent.click(guardar);
    const pregunta = ventana.getByText(
      "¿Vincular a Agencia Patagonia Tur SRL? No se puede deshacer.",
    );
    await expect.element(pregunta).toBeVisible();
    expect(m.cliente).not.toHaveBeenCalled();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
    await userEvent.click(ventana.getByRole("button", { name: "Volver" }));
    await expect.element(pregunta).not.toBeInTheDocument();
    await expect.element(ventana).toBeVisible();
    expect(m.cliente).not.toHaveBeenCalled();
    await userEvent.click(ventana.getByRole("button", { name: "Guardar" }));
    await userEvent.dblClick(ventana.getByRole("button", { name: "Vincular cliente" }));
    await vi.waitFor(() => expect(m.cliente).toHaveBeenCalledTimes(1));
    await expect.element(ventana).not.toBeInTheDocument();
    expect(m.cliente).toHaveBeenCalledTimes(1);
    expect(m.cliente.mock.calls[0]?.[1].get("parteId")).toBe("p1");
  });
});
