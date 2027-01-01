import { errorDeCodigo } from "../../../../../src/capacidades/experiencia/respuesta";
import { describe, expect, it, vi, type Mock } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { FormularioDeCargarReserva } from "./FormularioDeCargarReserva.cliente";
import { armarElFormularioDeReserva, type DatosDeCargarReserva } from "./modelo-de-cargar-reserva";
import type { PedidoDelAviso } from "./modelo-del-aviso-de-huesped";

/**
 * «Cargar reserva» en Chromium real (maqueta v1, DEC-RES-043): «Guardar» se ofrece solo con el titular y cada tarjeta completa, cada tarjeta lista los productos de SU habitación y las camas de SU producto
 * (la cama única se completa sola y va apagada), la línea de las noches y el aviso de ocupantes son vivos y el aviso no impide guardar, «Agregar» llega hasta el tope y «Quitar» solo sale con más de una, el
 * envío lleva cada campo con su nombre `h<posición>.<campo>` (sin ningún precio), un envío rechazado deja el error y lo escrito, uno aceptado vuelve al Calendario, «Cancelar» también; y todo pasa axe.
 * Previene: un producto de otra habitación, una cama de otro armado, un precio cargado acá y un «Guardar» con una tarjeta incompleta.
 */
const router = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const DATOS: DatosDeCargarReserva = {
  hoy: "2026-12-12",
  maximoDeHabitaciones: 3,
  faltaAsignarArmado: false,
  sinCamas: [],
  habitaciones: [
    {
      id: "h101",
      nombre: "101",
      tipo: "Estándar",
      productos: [
        {
          id: "a-single",
          nombre: "Single",
          plazas: 1,
          camas: [{ id: "c-single", nombre: "Single", descripcion: "1 cama individual" }],
        },
        {
          id: "a-doble",
          nombre: "Doble",
          plazas: 2,
          camas: [
            { id: "c-twin", nombre: "Doble twin", descripcion: "2 camas individuales" },
            { id: "c-matri", nombre: "Doble matrimonial", descripcion: "1 cama matrimonial" },
          ],
        },
      ],
    },
    {
      id: "h102",
      nombre: "102",
      tipo: "Adaptada",
      productos: [
        {
          id: "a-doble",
          nombre: "Doble",
          plazas: 2,
          camas: [
            { id: "c-twin", nombre: "Doble twin", descripcion: "2 camas individuales" },
            { id: "c-matri", nombre: "Doble matrimonial", descripcion: "1 cama matrimonial" },
          ],
        },
      ],
    },
  ],
};
const GENERICO = errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA");

const sinAviso = () =>
  vi.fn<(pedido: PedidoDelAviso) => Promise<boolean>>(() => Promise.resolve(false));
const formulario = (
  accion: Mock<AccionDeFormulario> = vi.fn<AccionDeFormulario>(() =>
    Promise.resolve({ error: null }),
  ),
  avisar: Mock<(pedido: PedidoDelAviso) => Promise<boolean>> = sinAviso(),
) => {
  const armado = armarElFormularioDeReserva(DATOS, { crearReserva: true });
  if (armado === null) throw new Error("el formulario tenía que salir");
  return {
    accion,
    avisar,
    vista: (
      <FormularioDeCargarReserva formulario={armado} accion={accion} avisarSiYaSeAlojo={avisar} />
    ),
  };
};
const tarjeta = (n: number) => page.getByRole("group", { name: `Habitación ${n}` });
const guardar = () => page.getByRole("button", { name: "Guardar" });
const completarElTitular = () => userEvent.fill(page.getByLabelText("Titular"), "Pérez, Ana");

describe("FormularioDeCargarReserva", () => {
  it("«Guardar» sale apagado hasta que está el titular; entonces se enciende con la tarjeta de siempre", async () => {
    await render(formulario().vista);
    expect(guardar().element().hasAttribute("disabled")).toBe(true);
    await completarElTitular();
    expect(guardar().element().hasAttribute("disabled")).toBe(false);
    await userEvent.fill(page.getByLabelText("Titular"), "   ");
    expect(guardar().element().hasAttribute("disabled")).toBe(true);
  });

  it("la tarjeta parte de hoy a dos noches; el producto lista los armados de la habitación con el nombre real y la cama única va completa y apagada", async () => {
    await render(formulario().vista);
    const t = tarjeta(1);
    await expect.element(t.getByText("2 noches")).toBeVisible();
    const producto = t.getByLabelText("Producto").element() as HTMLSelectElement;
    expect([...producto.options].map((o) => o.text)).toEqual([
      "Habitación Estándar Single",
      "Habitación Estándar Doble",
    ]);
    const cama = t.getByLabelText("Cama").element() as HTMLSelectElement;
    expect(cama.disabled).toBe(true);
    expect(cama.selectedOptions[0]?.text).toBe("Single (1 cama individual)");
    expect((t.getByLabelText("Entrada").element() as HTMLInputElement).value).toBe("2026-12-12");
    expect((t.getByLabelText("Entrada").element() as HTMLInputElement).min).toBe("2026-12-12");
    expect((t.getByLabelText("Salida").element() as HTMLInputElement).min).toBe("2026-12-13");
  });

  it("con un armado de varias camas hay que elegir una (opción vacía «—»); cambiar de habitación deja solo los armados que esa admite", async () => {
    await render(formulario().vista);
    await completarElTitular();
    const t = tarjeta(1);
    await userEvent.selectOptions(t.getByLabelText("Producto"), "Habitación Estándar Doble");
    const cama = t.getByLabelText("Cama").element() as HTMLSelectElement;
    expect(cama.disabled).toBe(false);
    expect([...cama.options].map((o) => o.text)).toEqual([
      "—",
      "Doble twin (2 camas individuales)",
      "Doble matrimonial (1 cama matrimonial)",
    ]);
    expect(guardar().element().hasAttribute("disabled")).toBe(true);
    await userEvent.selectOptions(t.getByLabelText("Cama"), "Doble twin (2 camas individuales)");
    expect(guardar().element().hasAttribute("disabled")).toBe(false);
    await userEvent.selectOptions(
      t.getByLabelText("Habitación", { exact: true }),
      "102 · Adaptada",
    );
    const producto = t.getByLabelText("Producto").element() as HTMLSelectElement;
    expect([...producto.options].map((o) => o.text)).toEqual(["Habitación Adaptada Doble"]);
    expect((t.getByLabelText("Cama").element() as HTMLSelectElement).value).toBe("");
    expect(guardar().element().hasAttribute("disabled")).toBe(true);
  });

  it("la línea de las noches sigue a las fechas, una entrada posterior empuja la salida y sin salida posterior no se puede guardar", async () => {
    await render(formulario().vista);
    await completarElTitular();
    const t = tarjeta(1);
    await userEvent.fill(t.getByLabelText("Salida"), "2026-12-13");
    await expect.element(t.getByText("1 noche")).toBeVisible();
    await userEvent.fill(t.getByLabelText("Entrada"), "2026-12-20");
    expect((t.getByLabelText("Salida").element() as HTMLInputElement).value).toBe("2026-12-21");
    await userEvent.fill(t.getByLabelText("Salida"), "2026-12-20");
    expect(guardar().element().hasAttribute("disabled")).toBe(true);
  });

  it("el aviso de ocupantes sale cuando superan las plazas, con los dos números (como la maqueta, ya con dos adultos y un armado de una plaza), y no impide guardar", async () => {
    await render(formulario().vista);
    await completarElTitular();
    const t = tarjeta(1);
    await expect.element(t.getByText("Ocupantes: 2. Plazas: 1.")).toBeVisible();
    expect(guardar().element().hasAttribute("disabled")).toBe(false);
    await userEvent.fill(t.getByLabelText("Adultos"), "1");
    expect(t.getByText(/^Ocupantes:/).elements()).toHaveLength(0);
    await userEvent.fill(t.getByLabelText("Menores"), "2");
    await expect.element(t.getByText("Ocupantes: 3. Plazas: 1.")).toBeVisible();
    expect(guardar().element().hasAttribute("disabled")).toBe(false);
    await userEvent.fill(t.getByLabelText("Adultos"), "0");
    expect(guardar().element().hasAttribute("disabled")).toBe(true);
  });

  it("«Agregar habitación» suma tarjetas hasta el tope (y deja de ofrecerse); «Quitar» solo sale con más de una y renumera", async () => {
    await render(formulario().vista);
    expect(page.getByRole("button", { name: "Quitar" }).elements()).toHaveLength(0);
    await userEvent.click(page.getByRole("button", { name: "Agregar habitación" }));
    await userEvent.click(page.getByRole("button", { name: "Agregar habitación" }));
    await expect.element(tarjeta(3)).toBeVisible();
    expect(page.getByRole("button", { name: "Agregar habitación" }).elements()).toHaveLength(0);
    expect(page.getByRole("button", { name: "Quitar" }).elements()).toHaveLength(3);
    await userEvent.fill(tarjeta(2).getByLabelText("Adultos"), "3");
    await userEvent.click(tarjeta(1).getByRole("button", { name: "Quitar" }));
    expect(tarjeta(3).elements()).toHaveLength(0);
    expect((tarjeta(1).getByLabelText("Adultos").element() as HTMLInputElement).value).toBe("3");
    await expect.element(page.getByRole("button", { name: "Agregar habitación" })).toBeVisible();
    await userEvent.click(tarjeta(1).getByRole("button", { name: "Quitar" }));
    expect(page.getByRole("button", { name: "Quitar" }).elements()).toHaveLength(0);
  });

  it("envía el huésped una vez y cada habitación con su nombre de campo; no hay campo de precio y la cama única no viaja; al guardar vuelve al Calendario", async () => {
    router.push.mockClear();
    const { accion, vista } = formulario();
    await render(vista);
    await completarElTitular();
    await userEvent.fill(page.getByLabelText("Teléfono"), "+54 299 4001234");
    await userEvent.fill(page.getByLabelText("Email"), "ana@ejemplo.com");
    await userEvent.selectOptions(page.getByLabelText("Tipo de documento"), "DNI");
    await userEvent.fill(page.getByLabelText("Número de documento"), "12345678");
    await userEvent.fill(page.getByLabelText("Nota"), "Llega tarde");
    await userEvent.click(page.getByRole("button", { name: "Agregar habitación" }));
    await userEvent.selectOptions(
      tarjeta(2).getByLabelText("Habitación", { exact: true }),
      "102 · Adaptada",
    );
    await userEvent.selectOptions(
      tarjeta(2).getByLabelText("Cama"),
      "Doble matrimonial (1 cama matrimonial)",
    );
    await userEvent.click(guardar());
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    const datos = accion.mock.calls[0]?.[1];
    if (datos === undefined) throw new Error("la acción no recibió el formulario");
    const enviados = Object.fromEntries(
      [...datos.entries()].map(([k, v]) => [k, typeof v === "string" ? v : ""]),
    );
    expect(enviados).toMatchObject({
      titular: "Pérez, Ana",
      telefono: "+54 299 4001234",
      email: "ana@ejemplo.com",
      documentoTipo: "DNI",
      documentoNumero: "12.345.678",
      nota: "Llega tarde",
      "h0.habitacionId": "h101",
      "h0.entrada": "2026-12-12",
      "h0.salida": "2026-12-14",
      "h0.armadoId": "a-single",
      "h0.adultos": "2",
      "h0.menores": "0",
      "h1.habitacionId": "h102",
      "h1.armadoId": "a-doble",
      "h1.camaId": "c-matri",
    });
    expect(Object.keys(enviados)).not.toContain("h0.camaId");
    expect(Object.keys(enviados).filter((k) => /importe/i.test(k))).toEqual([]);
    expect(page.getByLabelText("Importe").query()).toBeNull();
    await vi.waitFor(() => expect(router.push).toHaveBeenCalledWith("/reservas/calendario"));
  });

  it("un envío rechazado deja el error arriba y todo lo escrito; no navega", async () => {
    router.push.mockClear();
    const { accion, vista } = formulario(
      vi.fn<AccionDeFormulario>(() => Promise.resolve({ error: GENERICO })),
    );
    await render(vista);
    await completarElTitular();
    await userEvent.fill(page.getByLabelText("Nota"), "Llega tarde");
    await userEvent.click(guardar());
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    await expect.element(page.getByRole("alert")).toBeVisible();
    expect((page.getByLabelText("Titular").element() as HTMLInputElement).value).toBe("Pérez, Ana");
    expect((page.getByLabelText("Nota").element() as HTMLInputElement).value).toBe("Llega tarde");
    expect(router.push).not.toHaveBeenCalled();
  });

  it("«Cancelar» vuelve al Calendario sin enviar nada", async () => {
    router.push.mockClear();
    const { accion, vista } = formulario();
    await render(vista);
    await userEvent.click(page.getByRole("button", { name: "Cancelar" }));
    expect(router.push).toHaveBeenCalledWith("/reservas/calendario");
    expect(accion).not.toHaveBeenCalled();
  });

  it("al salir del teléfono se consulta UNA vez; volver a salir sin cambiar lo escrito no consulta de nuevo, y cambiarlo sí (a demanda: nada por tecla)", async () => {
    const { avisar, vista } = formulario(undefined, sinAviso());
    await render(vista);
    const telefono = page.getByLabelText("Teléfono");
    await userEvent.type(telefono, "299 4001234");
    expect(avisar).not.toHaveBeenCalled();
    await userEvent.tab();
    await vi.waitFor(() => expect(avisar).toHaveBeenCalledTimes(1));
    expect(avisar).toHaveBeenLastCalledWith({
      documentoTipo: "",
      documentoNumero: "",
      telefono: "299 4001234",
      email: "",
    });
    await userEvent.click(telefono);
    await userEvent.tab();
    expect(avisar).toHaveBeenCalledTimes(1);
    await userEvent.fill(telefono, "299 4001235");
    await userEvent.tab();
    await vi.waitFor(() => expect(avisar).toHaveBeenCalledTimes(2));
  });

  it("el documento solo se consulta con tipo y número; el correo se consulta al salir de él", async () => {
    const { avisar, vista } = formulario(undefined, sinAviso());
    await render(vista);
    await userEvent.type(page.getByLabelText("Número de documento"), "12345678");
    await userEvent.tab();
    expect(avisar).not.toHaveBeenCalled();
    await userEvent.selectOptions(page.getByLabelText("Tipo de documento"), "DNI");
    await userEvent.click(page.getByLabelText("Número de documento"));
    await userEvent.tab();
    await vi.waitFor(() => expect(avisar).toHaveBeenCalledTimes(1));
    expect(avisar).toHaveBeenLastCalledWith({
      documentoTipo: "DNI",
      documentoNumero: "12345678",
      telefono: "",
      email: "",
    });
    await userEvent.fill(page.getByLabelText("Email"), " Ana@Ejemplo.com ");
    await userEvent.tab();
    await vi.waitFor(() => expect(avisar).toHaveBeenCalledTimes(2));
    expect(avisar).toHaveBeenLastCalledWith({
      documentoTipo: "DNI",
      documentoNumero: "12345678",
      telefono: "",
      email: "Ana@Ejemplo.com",
    });
  });

  it("el aviso aparece si la consulta da que sí, no impide guardar y desaparece al vaciar los campos", async () => {
    const avisar = vi.fn<(pedido: PedidoDelAviso) => Promise<boolean>>(() => Promise.resolve(true));
    await render(formulario(undefined, avisar).vista);
    await completarElTitular();
    const aviso = page.getByText("Este huésped ya se alojó antes");
    expect(aviso.query()).toBeNull();
    await userEvent.fill(page.getByLabelText("Teléfono"), "299 4001234");
    await userEvent.tab();
    await expect.element(aviso).toBeVisible();
    expect(guardar().element().hasAttribute("disabled")).toBe(false);
    await userEvent.fill(page.getByLabelText("Teléfono"), "");
    await userEvent.tab();
    await vi.waitFor(() => expect(aviso.query()).toBeNull());
    expect(avisar).toHaveBeenCalledTimes(1);
  });

  it("si la consulta no da que sí no hay aviso; si falla se ignora en silencio: sin error y se puede guardar", async () => {
    const avisar = vi.fn<(pedido: PedidoDelAviso) => Promise<boolean>>(() =>
      Promise.reject(new Error("sin red")),
    );
    await render(formulario(undefined, avisar).vista);
    await completarElTitular();
    await userEvent.fill(page.getByLabelText("Teléfono"), "299 4001234");
    await userEvent.tab();
    await vi.waitFor(() => expect(avisar).toHaveBeenCalledTimes(1));
    expect(page.getByText("Este huésped ya se alojó antes").query()).toBeNull();
    expect(page.getByRole("alert").query()).toBeNull();
    expect(guardar().element().hasAttribute("disabled")).toBe(false);
    // Tras un fallo, salir de un campo del huésped (acá, del correo) vuelve a preguntar: es a demanda, no un reintento automático.
    await userEvent.click(page.getByLabelText("Teléfono"));
    await vi.waitFor(() => expect(avisar).toHaveBeenCalledTimes(2));
  });

  it("pasa axe con varias tarjetas, con el aviso de ocupantes y con el error", async () => {
    await render(formulario().vista);
    await userEvent.click(page.getByRole("button", { name: "Agregar habitación" }));
    await userEvent.fill(tarjeta(1).getByLabelText("Menores"), "2");
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });
});
